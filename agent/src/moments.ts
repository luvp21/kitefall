import { z } from "zod";

/** Instead of a time, a job or reminder can wait until the user opens a website or comes back to the laptop. */
export const moment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("site"), /** As the user calls it, such as YouTube. */ name: z.string().min(1).max(60), site: z.string() }),
  z.object({ kind: z.literal("back") }),
]);
export type Moment = z.infer<typeof moment>;

const MINUTE = 60_000;
/** The laptop was left alone this long, so touching it again counts as coming back. */
export const AWAY_MS = 10 * MINUTE;
/** Touched this recently means someone is there. */
const HERE_MS = 5000;
/** Looks come every few seconds. A gap this long means the laptop was asleep. */
const ASLEEP_MS = 2 * MINUTE;
/** "Every time" doesn't mean on every click. */
export const QUIET_MS = 60 * MINUTE;
/** Tabs that Kitefall just opened for a job are not the user drifting off. */
const OWN_TABS_MS = 15_000;

const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
/** "https://www.YouTube.com/feed" is youtube.com. Null if it is no website. */
export function readSite(text: string): string | null {
  const host = text.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^www\./, "");
  return HOST.test(host) ? host : null;
}

const LAPTOP = /^(?:my |the )?(?:laptop|computer|pc|desktop|desk)$/i;
/** What the model found, made safe. "unseen" is a moment Kitefall has no way to notice, such as opening a game. */
export function readMoment(opens: string, site: string): Moment | "unseen" | null {
  const name = opens.trim().slice(0, 60);
  if (!name) return null;
  if (LAPTOP.test(name)) return { kind: "back" };
  const host = readSite(site);
  return host ? { kind: "site", name, site: host } : "unseen";
}

type Waiting = { id: string; moment: Moment | null; addedAt: number };
type Options<T extends Waiting> = { list: () => readonly T[]; idleMs: () => Promise<number>; onMoment: (item: T) => void; now?: () => number };

/** Notices the moments that something waits for. */
export function watchMoments<T extends Waiting>({ list, idleMs, onMoment, now = Date.now }: Options<T>) {
  const seen = new Map<string, number>();
  // Kitefall starting may be the user opening the laptop. Only plans that are older than a short break count then.
  let isAway = true;
  let lookedAt = now();
  let ownTabsAt = -Infinity;
  let hasMet = false;

  function reach(item: T) {
    if (now() - (seen.get(item.id) ?? -Infinity) < QUIET_MS) return false;
    seen.set(item.id, now());
    onMoment(item);
    return true;
  }
  return {
    /** The extension is there, so opened sites can be noticed. */
    meet() { hasMet = true; },
    hasExtension: () => hasMet,
    /** For the extension, which compares addresses by itself and never sends one here. */
    sites() {
      hasMet = true;
      return list().flatMap(({ id, moment: waitsFor }) => (waitsFor?.kind === "site" ? [{ id, site: waitsFor.site }] : []));
    },
    /** The extension saw one of the sites being opened. */
    opened(id: string): boolean {
      const item = list().find((other) => other.id === id && other.moment?.kind === "site");
      return Boolean(item) && now() - ownTabsAt >= OWN_TABS_MS && reach(item!);
    },
    /** Kitefall is about to open tabs in the user's own browser. */
    openingTabs() { ownTabsAt = now(); },
    /** Called every few seconds. */
    async look() {
      const waiting = list().filter((item) => item.moment?.kind === "back");
      const wasAsleep = now() - lookedAt > ASLEEP_MS;
      lookedAt = now();
      if (wasAsleep) isAway = true;
      if (waiting.length === 0 && !isAway) return;
      const idle = await idleMs();
      if (idle >= AWAY_MS) { isAway = true; return; }
      if (!isAway || idle > HERE_MS) return;
      isAway = false;
      for (const item of waiting) if (now() - item.addedAt >= AWAY_MS) reach(item);
    },
  };
}
export type Moments = ReturnType<typeof watchMoments>;
