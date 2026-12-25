import { useEffect, useState } from "react";

export type HandedTab = { tabId: number; site: string };

/** The website in front of the user, and whether they handed it over. */
export function useHandedTab(windowId: number) {
  const [tab, setTab] = useState<HandedTab | null>(null);
  const [isHanded, setIsHanded] = useState(false);

  useEffect(() => {
    let current: HandedTab | null = null;
    async function look() {
      const [front] = await chrome.tabs.query({ active: true, windowId });
      const isWebsite = /^https?:/.test(front?.url ?? "");
      const site = isWebsite ? new URL(front.url ?? "").origin : null;
      if (current?.tabId === front?.id && current?.site === site) return;
      current = site && front.id !== undefined ? { tabId: front.id, site } : null;
      setTab(current);
      // A new page is never handed over by itself.
      setIsHanded(false);
    }
    const onMoved = () => void look();
    const onUpdated = (_: number, { url }: { url?: string }) => { if (url) void look(); };
    chrome.tabs.onActivated.addListener(onMoved);
    chrome.tabs.onUpdated.addListener(onUpdated);
    void look();
    return () => { chrome.tabs.onActivated.removeListener(onMoved); chrome.tabs.onUpdated.removeListener(onUpdated); };
  }, [windowId]);

  async function hand(isOn: boolean) {
    setIsHanded(isOn);
    if (!isOn || !tab) return;
    // Chrome asks the user itself, once for each website.
    const isGranted = await chrome.permissions.request({ origins: [`${tab.site}/*`] }).catch(() => false);
    if (!isGranted) setIsHanded(false);
  }
  return { tab, isHanded: isHanded && tab !== null, hand };
}
