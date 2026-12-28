import { z } from "zod";
import type { Central } from "./central.ts";
import { type Shelf, entries } from "./lists.ts";
import { nextTimes } from "./when.ts";

const MOST_TRIES = 5;
const AHEAD_MS = 14 * 24 * 60 * 60_000;
const YEARS_MS = 3650 * 24 * 60 * 60_000;
const MOST_TIMES = 30;
const MOST_REMINDERS = 100;
const RETRY_MS = 30_000;
const state = z.object({ version: z.number(), entries });

/** The lists are on the server, so the bot can use them while this laptop is off. Nothing of them is kept here. */
export function openSharedShelf({ ask }: Pick<Central, "ask">): Shelf {
  const load = async () => state.parse((await ask("/v1/lists")).body);
  return {
    read: async () => (await load()).entries,
    async change(change) {
      let now = await load();
      for (let tries = 0; tries < MOST_TRIES; tries++) {
        const update = change(now.entries);
        if (update === now.entries) return update;
        const { status, body } = await ask("/v1/lists", { version: now.version, entries: update });
        now = state.parse(body);
        if (status === 200) return now.entries;
      }
      throw new Error("The list kept changing");
    },
  };
}

/** As much of something for later as the server needs. */
type Coming = { id: string; title: string; when: string; isOnce: boolean; reminder: object | null; moment: object | null };
type Done = { id: string; at: number };
type Options = { central: Pick<Central, "ask" | "awakeSince">; list: () => readonly Coming[]; /** Ticked off in the chat while this laptop was off. */ onDone: (done: Done) => void; now?: () => number; retryMs?: number };

/** Tells the server which reminders are coming, so that it can speak up while this laptop is off. */
export function mirrorReminders({ central, list, onDone, now = Date.now, retryMs = RETRY_MS }: Options) {
  let sent = "";
  let sentAt = 0;
  let triedAt = -Infinity;
  let isBusy = false;
  const coming = () => list().filter(({ reminder, moment }) => reminder && !moment).slice(0, MOST_REMINDERS)
    .map((item) => ({ id: item.id, title: item.title.slice(0, 200), times: nextTimes(item, now() + (item.isOnce ? YEARS_MS : AHEAD_MS), MOST_TIMES, now()) }));
  async function send(items: ReturnType<typeof coming>, text: string) {
    isBusy = true;
    triedAt = now();
    try {
      const { status, body } = await central.ask("/v1/reminders", { items });
      if (status !== 200) return;
      sent = text;
      sentAt = now();
      for (const done of z.object({ done: z.array(z.object({ id: z.string(), at: z.number() })) }).parse(body).done) onDone(done);
    } catch (cause) { console.warn("The server doesn’t know the reminders yet:", (cause as Error).message); }
    finally { isBusy = false; }
  }
  return {
    /** Called every second. True once it is known what was ticked off while the laptop slept, or if the server can't say. */
    look(): boolean {
      const isNew = sentAt < central.awakeSince();
      const hasTried = triedAt >= central.awakeSince();
      if (isBusy) return !isNew;
      const items = coming();
      // The names and times that are left, so that a time that has passed sends nothing.
      const text = JSON.stringify(items.map(({ id, title, times }) => [id, title, times.at(-1)]));
      if ((isNew || text !== sent) && (!hasTried || now() - triedAt >= retryMs || (!isNew && text !== sent))) void send(items, text);
      return !isNew || hasTried;
    },
  };
}
