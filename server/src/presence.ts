/** A laptop says hello every few seconds. Without a word for this long, it is off. */
const QUIET_MS = 25_000;

/** Knows which laptops are on. Closing the lid tells nobody, so silence is what counts. */
export function createPresence({ now = Date.now, quietMs = QUIET_MS } = {}) {
  let last: ReadonlyMap<string, number> = new Map();
  let holding: ReadonlyMap<string, () => void> = new Map();
  const without = <Value>(map: ReadonlyMap<string, Value>, key: string) => new Map([...map].filter(([item]) => item !== key));
  const wake = (laptop: string) => { const end = holding.get(laptop); holding = without(holding, laptop); end?.(); };

  return {
    seen(laptop: string) { last = new Map(last).set(laptop, now()); },
    left(laptop: string) { last = without(last, laptop); },
    isHere: (laptop: string) => now() - (last.get(laptop) ?? -Infinity) < quietMs,
    hasSpokenSince: (laptop: string, time: number) => (last.get(laptop) ?? -Infinity) > time,
    /** Waits until there is news for this laptop. Only its latest question is held. */
    hold(laptop: string, ms: number, signal: AbortSignal): Promise<void> {
      wake(laptop);
      return new Promise((done) => {
        const end = () => { clearTimeout(timer); signal.removeEventListener("abort", end); if (holding.get(laptop) === end) holding = without(holding, laptop); done(); };
        const timer = setTimeout(end, ms);
        signal.addEventListener("abort", end);
        holding = new Map(holding).set(laptop, end);
        if (signal.aborted) end();
      });
    },
    wake,
    wakeAll: () => { for (const laptop of holding.keys()) wake(laptop); },
  };
}
export type Presence = ReturnType<typeof createPresence>;
