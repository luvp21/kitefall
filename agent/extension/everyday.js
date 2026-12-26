// Jobs in windows of the user's own Chrome, where they are signed in already. Only on while they have switched it on in the panel.
// Orders are fetched from Kitefall on this laptop. They only ever work in windows that were opened here, never in the user's other tabs.
import { obey } from "./tab.js";

const KITEFALL = "http://127.0.0.1:4747";
const ANYWHERE = { origins: ["<all_urls>"] };
const AGAIN_MS = 3000;
const PICTURE_QUALITY = 60;
const OURS = "ours";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const isOn = () => chrome.permissions.contains(ANYWHERE);
async function post(path, body) {
  const response = await fetch(KITEFALL + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Kitefall answered ${response.status}`);
  return response.json();
}

/** The windows opened here, by the tab they began with, and the tab each one is in now. A link may open a tab of its own. */
const readOurs = async () => (await chrome.storage.session.get(OURS))[OURS] ?? {};
let turn = Promise.resolve();
const changeOurs = (change) => { turn = turn.then(async () => { await chrome.storage.session.set({ [OURS]: change(await readOurs()) }); }).catch(() => {}); return turn; };
/** Pages in which a row is typed that will be repeated. */
const watched = new Set();

/** A window for a job, or a tab in the window of the job it goes on from. */
async function openWindow(place, beside) {
  const tab = await openBeside(beside) ?? await openAlone(place);
  await changeOurs((ours) => ({ ...ours, [tab.id]: tab.id }));
  return tab.id;
}
async function openAlone(place) {
  const about = { url: "about:blank", focused: false };
  // Chrome refuses a place that is mostly outside the screen. Then it may choose one itself.
  const { tabs: [tab] } = await chrome.windows.create({ ...about, ...place }).catch(() => chrome.windows.create(about));
  return tab;
}
async function openBeside(first) {
  const windowId = await windowOf(first);
  return windowId === null ? null : chrome.tabs.create({ windowId, url: "about:blank", active: true });
}
/** Null if the user closed that window in the meantime. */
async function windowOf(first) {
  const { [first]: tabId } = await readOurs();
  if (tabId === undefined) return null;
  return chrome.tabs.get(tabId).then(({ windowId }) => windowId, () => null);
}
/** Pages for the user to look at, in this order, next to the job that found them. */
async function openPages(first, urls) {
  const windowId = await windowOf(first);
  if (windowId === null) { await chrome.windows.create({ url: urls, focused: true }); return; }
  for (const [index, url] of urls.entries()) await chrome.tabs.create({ windowId, url, active: index === 0 });
  // Jobs work in a quarter of the screen, which is too small to read in.
  await chrome.windows.update(windowId, { state: "maximized", focused: true });
}
async function closeWindow(first, tabId) {
  await changeOurs(({ [first]: _, ...rest }) => rest);
  await chrome.tabs.remove(tabId);
}
/** Only while the job's own tab is in front, so nothing else the user opened there is ever in the picture. */
async function takePicture(tabId) {
  const { active, windowId } = await chrome.tabs.get(tabId);
  return active ? chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: PICTURE_QUALITY }) : null;
}

async function carryOut({ tabId: first, site, name, args }) {
  if (name === "new") return openWindow(...args);
  if (name === "pages") return openPages(first, ...args);
  const { [first]: tabId } = await readOurs();
  if (tabId === undefined) throw new Error("That window was closed");
  if (name === "close") return closeWindow(first, tabId);
  if (name === "picture") return takePicture(tabId);
  if (name === "watch") watched.add(tabId);
  if (name === "unwatch") watched.delete(tabId);
  return obey({ tabId, site, name, args });
}
async function answer(order) {
  const result = await carryOut(order).then((value) => ({ value: value ?? null }), (cause) => ({ problem: String(cause.message).slice(0, 300) }));
  await post("/api/tab", { id: order.id, ...result });
}

let isListening = false;
/** Asks for orders again and again. Each call to Chrome also keeps this script awake, and the alarm starts it again if it ever stops. */
async function takeOrders() {
  if (isListening) return;
  isListening = true;
  try {
    while (await isOn()) {
      const orders = await post("/api/everyday", { isOn: true }).catch(() => null);
      if (!orders) { await wait(AGAIN_MS); continue; }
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
