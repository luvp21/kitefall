import { readFile, rename, writeFile } from "node:fs/promises";
import { Cron } from "croner";
import { z } from "zod";

const routine = z.object({ id: z.uuid(), title: z.string(), details: z.string(), when: z.string(), said: z.string(), from: z.enum(["laptop", "phone"]), isOnce: z.boolean() });
export type Routine = z.infer<typeof routine>;
export type Upcoming = Routine & { next: number | null };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
type Said = { repeat: "now" | "once" | "daily" | "weekdays" | "weekly"; time: string; date: string; weekday: string };

/** Turns a plain time and date into a clock pattern. The model never writes the pattern itself, as it gets those wrong. Null means now. */
export function readWhen({ repeat, time, date, weekday }: Said): { when: string; isOnce: boolean } | null {
  const [, hour, minute] = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim()) ?? [];
  if (repeat === "now" || hour === undefined) return null;
  const at = `${Number(minute)} ${Number(hour)} * *`;
  if (repeat === "daily") return { when: `${at} *`, isOnce: false };
  if (repeat === "weekdays") return { when: `${at} 1-5`, isOnce: false };
  if (repeat === "weekly") return WEEKDAYS.includes(weekday) ? { when: `${at} ${WEEKDAYS.indexOf(weekday)}`, isOnce: false } : null;
  const when = `${date.trim()}T${hour.padStart(2, "0")}:${minute}:00`;
  return Date.parse(when) > Date.now() ? { when, isOnce: true } : null;
}

/** Jobs for later. They are kept on disk, and start by themselves while Kitefall is running. */
export async function openRoutines(file: string, onDue: (routine: Routine) => void, onChange: (list: Upcoming[]) => void) {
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
  function run(item: Routine) {
    onDue(item);
    if (item.isOnce) remove(item.id);
    else onChange(list());
  }
  const wind = (item: Routine) => { clocks.set(item.id, new Cron(item.when, { protect: true, unref: true }, () => run(item))); };

  return {
    list,
    /** Starts the clocks. A one-time job that came due while the laptop was off starts now. */
    start() {
      for (const item of routines) {
        if (item.isOnce && Date.parse(item.when) <= Date.now()) run(item);
        else wind(item);
      }
      onChange(list());
    },
    add(item: Omit<Routine, "id">) {
      const added = { ...item, id: crypto.randomUUID() };
      wind(added);
      save([...routines, added]);
    },
    remove,
    stop: () => { for (const clock of clocks.values()) clock.stop(); },
  };
}
