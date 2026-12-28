// Carries out the agent's orders in a tab the user handed over, or in a window Kitefall opened in their Chrome.
import { circleIn, seekSpotIn } from "./circle.js";
import { PRIVATE_WORDS } from "./private.js";
import { findIn, stateIn, stopWatchingIn, watchIn } from "./watch.js";
import { attachIn, busyIn, catchUploadsIn, chooseIn, clearCursorIn, factsIn, fillIn, holdFormsIn, pointIn, pressIn, readPageIn, robotCheckIn, scrollIn, stageIn, stayIn, wasHeldIn } from "./inpage.js";

const SETTLE_MS = 700;
/** The longest wait for what a press asked the website for, while the page says that it is still loading. */
const ANSWERS_WITHIN_MS = 8000;
const TAP_MS = 150;
const LOAD_LIMIT_MS = 20_000;
const LOOK_MS = 150;
const LONG_WAIT_MS = 3000;
const FALSE_AFTER_LOOKS = 4;
const MOST_WAITS = 20;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** What each element was called when the user was asked about it. */
const checked = new Map();

const stageOf = (tabId) => chrome.scripting.executeScript({ target: { tabId }, func: stageIn, injectImmediately: true }).then(([{ result }]) => result, () => "unreachable");
/** The long waits since the last answer, for Kitefall's own log. Only the website's name is in there. */
let longWaits = [];
export function takeLongWaits() { const taken = longWaits; longWaits = []; return taken; }
/** Waits until the page can be used. Chrome calls it complete only after its very last picture, and on a slow website every step would wait for that. */
async function loaded(tabId) {
  const from = Date.now();
  let saw = {};
  let falseGoodbyes = 0;
  let site = "";
  for (; Date.now() - from < LOAD_LIMIT_MS; await wait(LOOK_MS)) {
    const { status, url = "", pendingUrl } = await chrome.tabs.get(tabId);
    site = URL.canParse(url) ? new URL(url).hostname : "";
    // Asked every time, as the page only notices that it is being left once it was asked.
    const stage = await stageOf(tabId);
    if (status === "complete" || (!pendingUrl && stage === "here")) break;
    // A page also says goodbye when it only tries to open an app or an email. Chrome knows the next address if there really is one.
    falseGoodbyes = stage === "leaving" && !pendingUrl ? falseGoodbyes + 1 : 0;
    if (falseGoodbyes === FALSE_AFTER_LOOKS) await chrome.scripting.executeScript({ target: { tabId }, func: stayIn, injectImmediately: true }).catch(() => { /* It was left after all. */ });
    const why = pendingUrl ? "next page" : stage;
    saw = { ...saw, [why]: (saw[why] ?? 0) + 1 };
  }
  const ms = Date.now() - from;
  if (ms >= LONG_WAIT_MS) longWaits = [...longWaits, { site, ms, saw }].slice(-MOST_WAITS);
}

/** `site` is the only website of a handed-over tab. It is null in a window Kitefall opened itself, which may go anywhere. */
export async function obey({ tabId, site, name, args }) {
  if (name !== "stay") await loaded(tabId);
  const { url = "", windowId } = await chrome.tabs.get(tabId);
  const isWebsite = URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);
  if (site !== null && !(isWebsite && new URL(url).origin === site)) throw new Error(`The tab is no longer on ${site}, the only site that was handed over`);
  if (site === null && !isWebsite && name !== "open" && name !== "show") throw new Error("No website is open yet");

  // At once, as `loaded` has waited already. Chrome itself would wait for the very end of the page, and some shops never send it.
  const inPage = async (func, given = [], world = "ISOLATED") => (await chrome.scripting.executeScript({ target: { tabId }, func, args: given, world, injectImmediately: true }))[0].result;
  const onElement = async (func, [number, ...rest]) => (await inPage(pointIn, [number])) ?? inPage(func, [number, ...rest]);

  const busy = () => inPage(busyIn).catch(() => 0);
  /** Until the page no longer says that it is waiting for its website. */
  const untilAnswered = async (before) => {
    await wait(SETTLE_MS);
    for (const from = Date.now(); Date.now() - from < ANSWERS_WITHIN_MS && await busy() > before;) await wait(LOOK_MS);
  };

  const orders = {
    read: () => inPage(readPageIn, [PRIVATE_WORDS]),
    robot: () => inPage(robotCheckIn),
    async circle(mark) {
      if (mark) await inPage(seekSpotIn, [PRIVATE_WORDS]);
      return inPage(circleIn, [mark]);
    },
    /** The user's answer, once they have sent it from the page. */
    async ask(mark) {
      const answered = await inPage(circleIn, [mark]);
      return answered?.said ?? null;
    },
    async facts(number) {
      const facts = await inPage(factsIn, [number]);
      checked.set(`${tabId}:${number}`, facts?.label ?? "");
      return facts;
    },
    fill: (...given) => onElement(fillIn, given),
    choose: (...given) => onElement(chooseIn, given),
    /** One of the user's files, for an upload box. */
    async attach(file) {
      const failed = await inPage(pointIn, [file.number]);
      if (failed) return { failed, holds: [] };
      const before = await busy();
      const put = await inPage(attachIn, [file]);
      if (!put.failed) await untilAnswered(before);
      return put;
    },
    /** A file came instead of a new page. */
    stay: () => inPage(stayIn),
    async press(number, action, isAllowed) {
      const failed = await inPage(pointIn, [number]);
      if (failed) return { wasSent: false, failed };
      if (!isAllowed) await inPage(holdFormsIn, [], "MAIN");
      const before = await busy();
      await inPage(catchUploadsIn, [number], "MAIN");
      const problem = await inPage(pressIn, [number, action, checked.get(`${tabId}:${number}`) ?? ""]);
      await untilAnswered(before);
      // The page may have moved on, and then nothing was held back.
      const wasHeld = !isAllowed && await inPage(wasHeldIn).catch(() => false);
      return { wasSent: !wasHeld, failed: problem };
    },
    // The next four are for "show it once". After the first few rows nobody needs to follow the kite any more.
    watch: () => inPage(watchIn, [PRIVATE_WORDS]),
    unwatch: () => inPage(stopWatchingIn),
    state: () => inPage(stateIn),
    async find(target) {
      const found = await inPage(findIn, [target]);
      if (found) checked.set(`${tabId}:1`, (await inPage(factsIn, [1]))?.label ?? "");
      return found;
    },
    async put(action, value, isQuick) {
      const lost = isQuick ? null : await inPage(pointIn, [1]);
      return lost ?? inPage(action === "choose" ? chooseIn : fillIn, [1, value]);
    },
    async tap(action, isQuick) {
      const lost = isQuick ? null : await inPage(pointIn, [1]);
      if (lost) return lost;
      const problem = await inPage(pressIn, [1, action, checked.get(`${tabId}:1`) ?? ""]);
      await wait(TAP_MS);
      return problem;
    },
    scroll: (words = "") => inPage(scrollIn, [words]),
    async clear() { await inPage(circleIn, [null]); await inPage(clearCursorIn); },
    async open(address) {
      if (site !== null && new URL(address).origin !== site) throw new Error("That is another website");
      await chrome.tabs.update(tabId, { url: address });
      await wait(SETTLE_MS);
      await loaded(tabId);
    },
    async show() {
      await chrome.tabs.update(tabId, { active: true });
      await chrome.windows.update(windowId, { focused: true });
    },
  };
  if (!Object.hasOwn(orders, name)) throw new Error("Unknown order");
  return orders[name](...args);
}
