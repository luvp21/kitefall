/** Lets `most` through at once, and one more every `everyMs`. Returns the seconds to wait, or 0. */
export function createLimit(most: number, everyMs: number, now = Date.now) {
  let used: ReadonlyMap<string, { left: number; at: number }> = new Map();
  const leftOf = ({ left, at }: { left: number; at: number }) => Math.min(most, left + (now() - at) / everyMs);
  return {
    take(who: string): number {
      const left = leftOf(used.get(who) ?? { left: most, at: now() });
      if (left < 1) return Math.ceil(((1 - left) * everyMs) / 1000);
      used = new Map(used).set(who, { left: left - 1, at: now() });
      return 0;
    },
    /** Forgets whoever has everything back. */
    tidy() { used = new Map([...used].filter(([, item]) => leftOf(item) < most)); },
    size: () => used.size,
  };
}
export type Limit = ReturnType<typeof createLimit>;
