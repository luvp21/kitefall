import { isOurs, listen } from "./everyday.js";

void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// The panel must open straight away, while Chrome still counts this as the user's own key press.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "talk" || !tab) return;
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void chrome.storage.session.set({ talk: { windowId: tab.windowId, at: Date.now() } });
});

/*
 * "When I next open YouTube, remind me about the assignment."
 * The addresses are compared here. Kitefall on this laptop only hears which plan came up, never what was opened.
 */
const KITEFALL = "http://127.0.0.1:4747";
const post = async (path, body = {}) => {
  const response = await fetch(KITEFALL + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Kitefall answered ${response.status}`);
  return response.json();
};
const hostOf = (address) => { try { const { protocol, hostname } = new URL(address); return protocol.startsWith("http") ? hostname : ""; } catch { return ""; } };
const isOn = (host, site) => host === site || host.endsWith(`.${site}`);

async function look(address, before) {
  const host = hostOf(address);
  if (!host) return;
  // Kitefall being off is normal, and nothing is owed then.
  const waiting = await post("/api/sites").catch(() => []);
  // Going from one video to the next is not opening the site again.
  const due = waiting.filter(({ site }) => isOn(host, site) && !isOn(before, site));
  for (const { id } of due) await post("/api/opened", { id }).catch(() => {});
}

/** The last website of each tab. It stays in Chrome's memory and is gone when Chrome closes. */
const keyOf = (tabId) => `host-${tabId}`;
async function moveTo(tabId, address) {
  const key = keyOf(tabId);
  const { [key]: before = "" } = await chrome.storage.session.get(key);
  await chrome.storage.session.set({ [key]: hostOf(address) });
  return before;
}

chrome.tabs.onUpdated.addListener(async (tabId, { url }, { active }) => {
  if (!url) return;
  const before = await moveTo(tabId, url);
  // A tab that opens in the background counts once the user looks at it.
  if (active && !await isOurs(tabId)) await look(url, before);
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { url } = await chrome.tabs.get(tabId).catch(() => ({}));
  // Where a job goes is not something the user opened.
  if (url && !await isOurs(tabId)) await look(url, "");
});
chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(keyOf(tabId)));
/** Sites that are already open don't count as opened when the user clicks around in them. */
const readTabs = async () => { for (const { id, url } of await chrome.tabs.query({})) if (id && url) await moveTo(id, url); };
chrome.runtime.onInstalled.addListener(() => void readTabs());
chrome.runtime.onStartup.addListener(() => void readTabs());

listen();
