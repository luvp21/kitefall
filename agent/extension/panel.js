import { createBoard, createMic, listenToAgent, post } from "./board.js";
import { obey } from "./tab.js";

const $ = (id) => document.getElementById(id);
const LOST = "Bhai chal nahi raha. Laptop pe use chalu karo.";
const TALK_IS_FRESH_MS = 4000;
const PRIVACY = "Is page ka text Sarvam ko jayega.";
const say = (text) => { $("note").textContent = text; };
const { id: windowId } = await chrome.windows.getCurrent();
const panel = `window-${windowId}`;
const board = createBoard($("board"), { say, onDraw: (tasks) => { $("empty").hidden = tasks.length > 0; } });

/** The website in front of the user, and whether they handed it over. */
let current = null;
async function lookAtTab() {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  const isWebsite = /^https?:/.test(tab?.url ?? "");
  const site = isWebsite ? new URL(tab.url).origin : null;
  if (current && current.tabId === tab?.id && current.site === site) return;
  current = site ? { tabId: tab.id, site } : null;
  // A new page is never handed over by itself.
  $("use-tab").checked = false;
  $("use-tab").disabled = !current;
  $("site").textContent = current ? `${new URL(site).hostname}. ${PRIVACY}` : "Koi website kholo, phir ye chalega.";
}
chrome.tabs.onActivated.addListener(() => void lookAtTab());
chrome.tabs.onUpdated.addListener((_, { url }) => { if (url) void lookAtTab(); });

$("use-tab").addEventListener("change", async () => {
  if (!$("use-tab").checked || !current) return;
  // Chrome asks the user itself, once for each website.
  const isGranted = await chrome.permissions.request({ origins: [`${current.site}/*`] }).catch(() => false);
  if (!isGranted) $("use-tab").checked = false;
});

async function give(text) {
  const tab = $("use-tab").checked && current ? { panel, ...current } : null;
  const { added } = await post("/api/tasks", { text, tab });
  say(added > 0 ? "" : `Suna: "${text}". Ismein koi kaam nahi mila.`);
}

const mic = createMic($("mic"), { say, onHeard: give });
async function talk() {
  // A side panel can't show Chrome's microphone question, so the first time it is asked in a tab.
  const { state } = await navigator.permissions.query({ name: "microphone" });
  if (state === "granted") return mic.toggle().catch(() => say("Mic nahi mila. Koi aur app use kar raha hai?"));
  say("Pehli baar mic allow karna hoga.");
  await chrome.tabs.create({ url: "mic.html" });
}
$("mic").addEventListener("click", () => void talk());

const isForUs = (request) => request?.windowId === windowId && Date.now() - request.at < TALK_IS_FRESH_MS;
chrome.storage.session.onChanged.addListener(({ talk: request }) => { if (isForUs(request?.newValue)) void talk(); });

$("message").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  $("orders").requestSubmit();
});
$("orders").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  say("Samajh raha hoon…");
  try {
    await give(text);
    $("message").value = "";
  } catch (cause) {
    say(cause.message);
  }
});

void listenToAgent({
  panel, onTasks: board.show,
  onOrder: async (order) => {
    const answer = await obey(order).then((value) => ({ value: value ?? null }), (cause) => ({ problem: String(cause.message).slice(0, 300) }));
    await post("/api/tab", { id: order.id, ...answer });
  },
  onLost: () => say(LOST), onFound: () => { if ($("note").textContent === LOST) say(""); },
});
void board.watchPictures();
await lookAtTab();
const { talk: request } = await chrome.storage.session.get("talk");
if (isForUs(request)) void talk();
