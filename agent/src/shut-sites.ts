const MAX_TRIES = 3;

/** Counts how often a website didn't open. Other addresses on it count too, or an agent tries them one after another for minutes. */
export function createShutSites() {
  let failed: ReadonlyMap<string, number> = new Map();
  const set = (site: string, times: number) => { failed = new Map([...failed, [site, times]]); };
  return {
    isShut: (site: string) => (failed.get(site) ?? 0) >= MAX_TRIES,
    opened: (site: string) => set(site, 0),
    didNotOpen: (site: string) => set(site, (failed.get(site) ?? 0) + 1),
  };
}

export const tellShut = (site: string) => `${site} didn't open ${MAX_TRIES} times in a row, so it isn't tried again. Carry on without it, or finish and tell the user plainly that the site isn't opening and what is left.`;
