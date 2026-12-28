import { readFile, rename, writeFile } from "node:fs/promises";
import { Cron } from "croner";
import { z } from "zod";
import { LANGUAGES } from "./language.ts";
import type { Move } from "./lift.ts";
import { moment } from "./moments.ts";
import { sources } from "./tasks.ts";
export { readGivenWhen, readWhen } from "./when.ts";

const routine = z.object({ id: z.uuid(), title: z.string(), details: z.string(), when: z.string(), said: z.string(), from: z.enum(sources), isOnce: z.boolean(),
  /** Something the user does themselves. Kitefall speaks up just before it, instead of doing it. */
  reminder: z.object({ person: z.string(), /** After a wait, such as ten minutes, it comes on time and not early. */ isExact: z.boolean().default(false) }).nullable().default(null),
  /** Set for what waits for something to happen. It has no clock, and `when` is empty. */
  moment: moment.nullable().default(null),
  /** The step it belongs to, if a finished job left one with a last date. */
  step: z.object({ taskId: z.string(), lastDate: z.string() }).nullable().default(null), addedAt: z.number().default(0),
  /** For what repeats: the last of its times that was dealt with, so none is lost while the laptop is off, and none comes twice. */
  cameAt: z.number().default(0),
  /** How long it had been put off when it was handed over. */
  putOffDays: z.number().default(0),
  /** The first small steps, worked out ahead so that starting takes one tap. */
  moves: z.array(z.object({ text: z.string(), say: z.string(), minutes: z.number() })).default([]),
  language: z.enum(LANGUAGES).default("English") });
export type Routine = z.infer<typeof routine>;
export type Upcoming = Routine & { next: number | null };

/** How long before its time a reminder speaks up. */
export const EARLY_MS = 2 * 60_000;
/** Work that repeats and was missed while the laptop was off still starts within this time, once. After that, its next time is near enough. */
const CATCH_UP_MS = 12 * 60 * 60_000;
/** Jobs for later. They are kept on disk, and start by themselves while Kitefall is running. */
export async function openRoutines(file: string, onDue: (routine: Routine) => void, onRing: (routine: Routine, at: number) => void, onChange: (list: Upcoming[]) => void) {
  const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "[]"; throw cause; });
  let routines: readonly Routine[] = z.array(routine).parse(JSON.parse(text));
  const clocks = new Map<string, Cron>();
  let saving: Promise<void> = Promise.resolve();

  const list = (): Upcoming[] => routines.map((item) => ({ ...item, next: clocks.get(item.id)?.nextRun()?.getTime() ?? null })).sort((a, b) => (a.next ?? 0) - (b.next ?? 0));
  function save(update: readonly Routine[]) {
    routines = update;
    saving = saving.then(async () => { await writeFile(`${file}.new`, JSON.stringify(update), { mode: 0o600 }); await rename(`${file}.new`, file); }).catch((cause) => console.error("Jobs for later could not be saved:", cause));
    onChange(list());
  }
  function remove(id: string) {
    clocks.get(id)?.stop();
    clocks.delete(id);
    save(routines.filter((item) => item.id !== id));
  }
  const cameAt = (id: string, at: number) => save(routines.map((item) => (item.id === id ? { ...item, cameAt: at } : item)));
  function run(item: Routine) {
    onDue(item);
    if (item.isOnce) remove(item.id);
    else cameAt(item.id, Date.now());
  }
  /** The latest time of something that repeats which has come but was not dealt with. Yesterday's medicine is not asked about any more. */
  function missedOf({ id, addedAt, cameAt: last, reminder }: Routine, until: number): number | null {
    const since = reminder ? new Date(until).setHours(0, 0, 0, 0) - 1 : until - CATCH_UP_MS;
    const nextAfter = (time: number) => clocks.get(id)?.nextRun(new Date(time))?.getTime() ?? Infinity;
    let found: number | null = null;
    for (let at = nextAfter(Math.max(addedAt, last, since)); at <= until; at = nextAfter(at)) found = at;
    return found;
  }
  /** Reminders are looked at every second, as they come before the time on their clock. These are the one-time ones that rang since the start. */
  const rung = new Map<string, number>();
  const wind = (item: Routine) => { if (!item.moment) clocks.set(item.id, item.reminder ? new Cron(item.when, { paused: true }) : new Cron(item.when, { protect: true, unref: true }, () => run(item))); };

  return {
    list,
    /** Starts the clocks. A job that came due while the laptop was off starts now. */
    start() {
      for (const item of routines) {
        const isWork = !item.moment && !item.reminder;
        if (isWork && item.isOnce && Date.parse(item.when) <= Date.now()) { run(item); continue; }
        wind(item);
        if (isWork && !item.isOnce && missedOf(item, Date.now()) !== null) run(item);
      }
      onChange(list());
    },
    add(item: Omit<Routine, "id" | "addedAt" | "cameAt" | "moves" | "moment" | "step" | "putOffDays"> & Partial<Pick<Routine, "moment" | "step" | "putOffDays">>): string {
      const added = { moment: null, step: null, moves: [], putOffDays: 0, ...item, id: crypto.randomUUID(), addedAt: Date.now(), cameAt: 0 };
      wind(added);
      save([...routines, added]);
      return added.id;
    },
    /** Keeps the first steps for later. */
    prepare(id: string, moves: Move[]) { if (routines.some((item) => item.id === id)) save(routines.map((item) => (item.id === id ? { ...item, moves } : item))); },
    /** What it waited for just happened. */
    reach(id: string) {
      const item = routines.find((other) => other.id === id);
      if (item?.reminder) onRing(item, Date.now());
      else if (item) run(item);
    },
    remove,
    /** Speaks up for every reminder whose time is near. A one-time reminder stays on the list until it is dealt with, so a restart can't lose it. */
    look(now = Date.now()) {
      for (const item of routines) {
        if (!item.reminder || item.moment) continue;
        const until = now + (item.reminder.isExact ? 0 : EARLY_MS);
        const at = item.isOnce ? Date.parse(item.when) : missedOf(item, until);
        if (at === null || at > until || rung.get(item.id) === at) continue;
        if (item.isOnce) rung.set(item.id, at);
        else cameAt(item.id, at);
        onRing(item, at);
      }
    },
    /** A reminder was dealt with. Repeating ones come back at their next time. */
    settle(id: string) { if (routines.find((item) => item.id === id)?.isOnce) remove(id); },
    /** This time of it was dealt with elsewhere. */
    heard(id: string, at: number) { const item = routines.find((other) => other.id === id); if (item?.isOnce) remove(id); else if (item) cameAt(id, Math.max(at, item.cameAt)); },
    stop: () => { for (const clock of clocks.values()) clock.stop(); },
  };
}
