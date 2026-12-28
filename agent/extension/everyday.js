// Jobs in tabs of the user's own Chrome, where they are signed in already. Only on while they have switched it on in the panel.
// Orders are fetched from Kitefall on this laptop. They only ever work in tabs that were opened here, never in the user's others.
import { obey, takeLongWaits } from "./tab.js";

const KITEFALL = "http://127.0.0.1:4747";
const ANYWHERE = { origins: ["<all_urls>"] };
const AGAIN_MS = 3000;
const PICTURE_QUALITY = 60;
/** From coming to the front until the page can be seen. */
const PAINT_MS = 300;
/** All tabs of Kitefall are kept together, so they can be folded away or closed at once. */
const GROUP = { title: "Kitefall", color: "grey" };
/** What changes a page. A tab in which none of this happened holds nothing the user still needs. */
const CHANGES = new Set(["fill", "choose", "attach", "press", "put", "tap"]);
const OURS = "ours";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const isOn = () => chrome.permissions.contains(ANYWHERE);
async function post(path, body) {
  const response = await fetch(KITEFALL + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Kitefall answered ${response.status}`);
  return response.json();
}

/** The tabs opened here, by the one each job began with, and the tab it is in now. A link may open a tab of its own. */
const readOurs = async () => (await chrome.storage.session.get(OURS))[OURS] ?? {};
let turn = Promise.resolve();
const changeOurs = (change) => { turn = turn.then(async () => { await chrome.storage.session.set({ [OURS]: change(await readOurs()) }); }).catch(() => {}); return turn; };
export const isOurs = async (tabId) => Object.values(await readOurs()).includes(tabId);
/** Tabs come and go one at a time, so two jobs never make two groups, or a picture of each other. */
let place = Promise.resolve();
const inTurn = (run) => { const ran = place.then(run); place = ran.catch(() => {}); return ran; };
/** Pages in which a row is typed that will be repeated. */
const watched = new Set();
/** The jobs that opened pages for the user, and those that changed something in their own tab. */
const opened = new Map();
const changed = new Set();

/** Where Kitefall works already, or where its board is, or else where the user was last. Null if no window is open. */
async function findWindow() {
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  const ours = Object.values(await readOurs());
  const near = tabs.findLast(({ id }) => ours.includes(id)) ?? tabs.find(isBoard);
  if (near) return near.windowId;
  return chrome.windows.getLastFocused({ windowTypes: ["normal"] }).then(({ id }) => id, () => null);
}
/** A list of pages that a job opened is one of its results, and not the board. */
const isBoard = ({ url = "" }) => url.startsWith(`${KITEFALL}/`) && !url.startsWith(`${KITEFALL}/list`);
async function addTab(windowId, url, isInFront) {
  if (windowId === null) return (await chrome.windows.create({ url, focused: isInFront })).tabs[0];
  return chrome.tabs.create({ windowId, url, active: isInFront });
}
async function gather({ id, windowId }) {
  try {
    const [group] = await chrome.tabGroups.query({ windowId, title: GROUP.title });
    const groupId = await chrome.tabs.group({ tabIds: id, ...(group ? { groupId: group.id } : { createProperties: { windowId } }) });
    if (!group) await chrome.tabGroups.update(groupId, GROUP);
  } catch { /* Only the order in the tab bar is lost. */ }
}

/** A tab for a job. It never takes the place of what the user is busy with, or of the board they watch it on. */
async function openTab(isUserBusy) {
  const windowId = await findWindow();
  const [inFront] = windowId === null ? [] : await chrome.tabs.query({ windowId, active: true });
  const tab = await addTab(windowId, "about:blank", !isUserBusy && !(inFront && isBoard(inFront)));
  await changeOurs((ours) => ({ ...ours, [tab.id]: tab.id }));
  await gather(tab);
  return tab.id;
}
/** Pages for the user to look at, in this order. The first one is in front. */
async function openPages(first, urls) {
  let windowId = await findWindow();
  for (const [index, url] of urls.entries()) {
    const tab = await addTab(windowId, url, index === 0);
    ({ windowId } = tab);
    await gather(tab);
  }
  opened.set(first, urls);
  await chrome.windows.update(windowId, { focused: true });
}
/** The board itself comes to the front, wherever the user left it. It opens if there is none. */
async function showBoard() {
  const home = `${KITEFALL}/`;
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  const board = tabs.find(({ url }) => url === home) ?? tabs.find(isBoard) ?? await addTab(await findWindow(), home, true);
  await chrome.tabs.update(board.id, { active: true, ...(board.url === home || board.pendingUrl === home ? {} : { url: home }) });
  await chrome.windows.update(board.windowId, { focused: true });
}
async function closeTab(first, tabId) {
  await changeOurs(({ [first]: _, ...rest }) => rest);
  await chrome.tabs.remove(tabId);
}
/** The job is over. Its own tab stays, unless the user has the pages they wanted and nothing was changed in this one. */
async function rest(first, tabId) {
  const { url } = await chrome.tabs.get(tabId);
  const pages = opened.get(first) ?? [];
  if (url === "about:blank" || pages.includes(url) || (pages.length > 0 && !changed.has(first))) return closeTab(first, tabId);
  return obey({ tabId, site: null, name: "clear", args: [] });
}

/** Only while the job's own tab is in front, so nothing else of the user is ever in the picture. It comes to the front for a moment if nobody is at the laptop. */
async function takePicture(tabId, mayComeForward) {
  const { active, windowId } = await chrome.tabs.get(tabId);
  if (!active && !mayComeForward) return null;
  const [before] = await chrome.tabs.query({ windowId, active: true });
  if (!active) { await chrome.tabs.update(tabId, { active: true }); await wait(PAINT_MS); }
  const picture = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: PICTURE_QUALITY });
  const isStillInFront = (await chrome.tabs.get(tabId)).active;
  if (!active && before && isStillInFront) await chrome.tabs.update(before.id, { active: true });
  return isStillInFront ? picture : null;
}

async function carryOut({ tabId: first, site, name, args }) {
  if (name === "new") return inTurn(() => openTab(...args));
  if (name === "pages") return inTurn(() => openPages(first, ...args));
  if (name === "board") return inTurn(showBoard);
  const { [first]: tabId } = await readOurs();
  if (tabId === undefined) throw new Error("That tab was closed");
  if (name === "close") return closeTab(first, tabId);
  if (name === "rest") return rest(first, tabId);
  if (name === "picture") return inTurn(() => takePicture(tabId, ...args));
  if (name === "watch") watched.add(tabId);
  if (name === "unwatch") watched.delete(tabId);
  if (CHANGES.has(name)) changed.add(first);
  return obey({ tabId, site, name, args });
}
async function answer(order) {
  const result = await carryOut(order).then((value) => ({ value: value ?? null }), (cause) => ({ problem: String(cause.message).slice(0, 300) }));
  await post("/api/tab", { id: order.id, ...result, waits: takeLongWaits() });
}

let isListening = false;
/** Asks for orders again and again. Each call to Chrome also keeps this script awake, and the alarm starts it again if it ever stops. */
async function takeOrders() {
  if (isListening) return;
  isListening = true;
  try {
    while (await isOn()) {
      const orders = await post("/api/everyday", { isOn: true, version: chrome.runtime.getManifest().version }).catch(() => null);
      if (!orders) { await wait(AGAIN_MS); continue; }
      // Kitefall was updated, and its new files are in the folder this came from.
      if (orders.some(({ name }) => name === "renew")) { chrome.runtime.reload(); return; }
      for (const order of orders) void answer(order).catch(() => { /* Kitefall was closed in the meantime. */ });
    }
  } finally { isListening = false; }
}

export function listen() {
  chrome.permissions.onAdded.addListener(() => void takeOrders());
  chrome.permissions.onRemoved.addListener(async () => { if (!await isOn()) await post("/api/everyday", { isOn: false }).catch(() => { /* It hears it the next time it looks. */ }); });
  chrome.alarms.onAlarm.addListener(() => void takeOrders());
  void chrome.alarms.create("orders", { periodInMinutes: 0.5 });
  chrome.tabs.onCreated.addListener(({ id, openerTabId }) => void changeOurs((ours) => {
    const first = Object.keys(ours).find((key) => ours[key] === openerTabId);
    return first ? { ...ours, [first]: id } : ours;
  }));
  // When a tab that a link opened is closed, the job is back in the one before it.
  chrome.tabs.onRemoved.addListener((tabId) => {
    watched.delete(tabId);
    void changeOurs((ours) => Object.fromEntries(Object.entries(ours).filter(([first]) => Number(first) !== tabId).map(([first, now]) => [first, now === tabId ? Number(first) : now])));
  });
  chrome.tabs.onUpdated.addListener((tabId, { status }) => { if (status === "complete" && watched.has(tabId)) void obey({ tabId, site: null, name: "watch", args: [] }).catch(() => {}); });
  chrome.runtime.onMessage.addListener(({ kitefall }, { tab, id }) => {
    if (!kitefall || id !== chrome.runtime.id || !watched.has(tab?.id)) return;
    void readOurs().then((ours) => { const first = Object.keys(ours).find((key) => ours[key] === tab.id); return first && post("/api/noted", { tabId: Number(first), step: kitefall.step, saw: kitefall.saw }); }).catch(() => {});
  });
  void takeOrders();
}
