import { useSyncExternalStore } from "react";

const MOVED = "kitefall:moved";
const subscribe = (tell: () => void) => {
  addEventListener("popstate", tell);
  addEventListener(MOVED, tell);
  return () => { removeEventListener("popstate", tell); removeEventListener(MOVED, tell); };
};

/** Where you are lives in the address, so back, reload and a copied link all work. */
export function usePlace() {
  const address = useSyncExternalStore(subscribe, () => location.pathname + location.search);
  const url = new URL(address, location.origin);
  const go = (path: string, isReplacing = false) => {
    history[isReplacing ? "replaceState" : "pushState"](null, "", path);
    dispatchEvent(new Event(MOVED));
  };
  /** Changes one part of the address, such as the open task. An empty value removes it. */
  const set = (name: string, value: string | null, isReplacing = false) => {
    const next = new URL(location.href);
    if (value) next.searchParams.set(name, value);
    else next.searchParams.delete(name);
    go(next.pathname + next.search, isReplacing);
  };
  return { path: url.pathname, get: (name: string) => url.searchParams.get(name), go, set };
}
export type Place = ReturnType<typeof usePlace>;
