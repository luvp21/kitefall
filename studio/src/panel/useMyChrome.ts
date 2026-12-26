import { useEffect, useState } from "react";

const ANYWHERE = { origins: ["<all_urls>"] };

/** Whether jobs may open windows in this Chrome. Chrome keeps the answer itself, and the background script works for as long as it is yes. */
export function useMyChrome() {
  const [isAllowed, setIsAllowed] = useState(false);
  useEffect(() => {
    const look = () => void chrome.permissions.contains(ANYWHERE).then(setIsAllowed);
    look();
    chrome.permissions.onAdded.addListener(look);
    chrome.permissions.onRemoved.addListener(look);
    return () => { chrome.permissions.onAdded.removeListener(look); chrome.permissions.onRemoved.removeListener(look); };
  }, []);
  /** Chrome asks the user itself, and only right after their own click. */
  const allow = (isOn: boolean) => (isOn ? chrome.permissions.request(ANYWHERE) : chrome.permissions.remove(ANYWHERE)).then((isDone) => setIsAllowed(isOn ? isDone : !isDone), () => { /* It stays as it was. */ });
  return { isAllowed, allow };
}
