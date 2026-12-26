import { useEffect } from "react";

/** The one in Kitefall's folder. Pages of an extension are read from there each time, but its background script is not. */
async function versionInFolder(): Promise<string> {
  const { version } = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json() as { version: string };
  return version;
}

/** After an update of Kitefall, Chrome goes on with the extension it loaded before. This starts it again, unless a job is going on in it. */
export function useNewest(isIdle: boolean) {
  useEffect(() => {
    if (!isIdle) return;
    void versionInFolder().then((version) => { if (version !== chrome.runtime.getManifest().version) chrome.runtime.reload(); }, (cause: Error) => console.warn("The version in the folder could not be read:", cause.message));
  }, [isIdle]);
}
