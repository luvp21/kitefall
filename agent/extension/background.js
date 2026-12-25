void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// The panel must open straight away, while Chrome still counts this as the user's own key press.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "talk" || !tab) return;
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void chrome.storage.session.set({ talk: { windowId: tab.windowId, at: Date.now() } });
});
