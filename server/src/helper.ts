import { inWords } from "../../agent/src/language.ts";
import { type Lists, type Shelf, createLists, tellList } from "../../agent/src/lists.ts";
import { splitTasks } from "../../agent/src/split.ts";
import { nextTimes, readGivenWhen } from "../../agent/src/when.ts";
import type { Limit } from "./limits.ts";
import type { Kept, Laptop, Store } from "./store.ts";

const DAY = 24 * 60 * 60_000;
/** How far ahead something that repeats is written down. */
export const AHEAD_MS = 14 * DAY;
export const MOST_TIMES = 30;
/** Only these are worth a look by the model, as everything else waits for the laptop anyway. */
const REMINDS = /\bremind|\balarm\b|\bwake me\b|\byaad\b|याद|\b\d{1,2}([:.]\d\d)?\s*(am|pm|baje|bje)\b|\bbaad\b|बजे|ਵਜੇ|વાગ્યે|વાગે/iu;
const clock = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export type Helped = { /** What the user hears. */ say: string | null; /** It is settled, so the laptop needn't see it. */ isDone: boolean; /** How it is listed while it waits. */ label?: string };
type Options = { store: Store; limit: Limit; now?: () => number; ask?: Parameters<typeof createLists>[1]; split?: typeof splitTasks };

/** Does what needs no laptop while it is off: the running lists, and reminders. */
export function createHelper({ store, limit, now = Date.now, ask, split = splitTasks }: Options) {
  const shelfOf = (laptop: string): Shelf => ({ read: async () => store.lists(laptop).entries, change: async (change) => store.changeLists(laptop, change) });
  const listsOf = (laptop: string): Lists => createLists(shelfOf(laptop), ask);

  async function remind({ id }: Laptop, kept: Kept, text: string): Promise<Helped | null> {
    const { jobs } = await split(text, [], kept.sentAt);
    const timed = jobs.flatMap((job) => { const time = job.reminder && !job.opens.trim() ? readGivenWhen(job, kept.sentAt) : null; return time ? [{ title: job.title, times: nextTimes(time, now() + (time.isOnce ? 3650 * DAY : AHEAD_MS), MOST_TIMES, now()), isOnce: time.isOnce }] : []; });
    const coming = timed.filter(({ times }) => times.length > 0);
    if (coming.length === 0) return null;
    store.remind(id, `m${kept.id}`, coming.flatMap(({ title, times }) => times.map((at) => ({ at, title, isAlone: coming.length === jobs.length }))));
    return { say: null, isDone: false, label: `⏰ ${coming.map(({ title, times, isOnce }) => `${title}, ${clock.format(times[0])}${isOnce ? "" : ", repeats"}`).join("; ")}` };
  }

  return {
    /** Null if it simply waits for the laptop. */
    async take(laptop: Laptop, kept: Kept): Promise<Helped | null> {
      const { message } = kept.update;
      const text = String(message?.text ?? "").trim();
      if (!text || text.startsWith("/") || limit.take(laptop.id)) return null;
      const listed = await listsOf(laptop.id).hear(text);
      if (listed) {
        const say = tellList(listed, laptop.isHinglish);
        // The laptop reads the list itself when it is back, so an order waits as it was written.
        if (listed.action === "do" || listed.action === "use") return listed.work ? { say: null, isDone: false, label: `🛒 ${text}` } : { say, isDone: true };
        if (!listed.work) return { say, isDone: true };
        store.rewrite(laptop.id, { ...kept, update: { ...kept.update, message: { ...message, text: listed.work } } });
        return { say, isDone: false };
      }
      return REMINDS.test(text) ? remind(laptop, kept, text) : null;
    },
  };
}
export type Helper = ReturnType<typeof createHelper>;
export const reminderText = (title: string, isHinglish: boolean) => `⏰ ${inWords(isHinglish ? "Hinglish" : "English", "Time for this", "Iska time ho gaya")}: ${title}`;
