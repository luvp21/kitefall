/** Where Node keeps the open connections of `fetch`. */
const KEPT = [Symbol.for("undici.globalDispatcher.1"), Symbol.for("undici.globalDispatcher.2")];
type Dispatcher = { close: () => Promise<void>; constructor: new () => Dispatcher };

/**
 * After a sleep, connections look open that the other side gave up long ago, and a request on one waits for nothing.
 * New requests get new connections, and what is still going on may end.
 */
export function useNewConnections() {
  const all = globalThis as unknown as Record<symbol, Dispatcher | undefined>;
  for (const place of KEPT) {
    const old = all[place];
    if (!old || typeof old.close !== "function") continue;
    all[place] = new old.constructor();
    void old.close().catch(() => { /* They were dead already. */ });
  }
}
