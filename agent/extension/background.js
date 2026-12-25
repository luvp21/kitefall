void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// The panel must open straight away, while Chrome still counts this as the user's own key press.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "talk" || !tab) return;
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void chrome.storage.session.set({ talk: { windowId: tab.windowId, at: Date.now() } });
});

const AGENT = "http://127.0.0.1:4747";
/** Mummy only cares about these. Every other page stays between the user and Chrome. */
const FUN = ["youtube.com", "netflix.com", "primevideo.com", "hotstar.com", "instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "twitch.tv", "snapchat.com", "9gag.com"];

function funSite(address) {
  const host = URL.canParse(address ?? "") ? new URL(address).hostname : "";
  return FUN.find((site) => host === site || host.endsWith(`.${site}`)) ?? null;
}

/** Tells Kitefall which distracting page is in front, but only while the user has Mummy sitting with them. */
async function tellMummy() {
  const { isOn } = await fetch(`${AGENT}/api/mummy`).then((response) => response.json());
  if (!isOn) return;
  const window = await chrome.windows.getLastFocused();
  const [tab] = window.focused ? await chrome.tabs.query({ active: true, windowId: window.id }) : [];
  const site = tab?.incognito ? null : funSite(tab?.url);
  await fetch(`${AGENT}/api/seen`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site: site && { site, title: (tab.title ?? "").slice(0, 300) } }) });
}
const look = () => void tellMummy().catch(() => { /* Kitefall isn't running, so there is nobody to tell. */ });
chrome.tabs.onActivated.addListener(look);
chrome.tabs.onUpdated.addListener((_, change) => { if (change.url || change.title) look(); });
chrome.windows.onFocusChanged.addListener(look);
