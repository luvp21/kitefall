import type { Routine } from "./routines.ts";
import type { Task } from "./tasks.ts";

const AT_HOUR = 10;
const DAYS_AHEAD = 1;
const FURTHEST_DAYS = 730;
const DAY_MS = 86_400_000;
/** A reminder that was just dealt with must not come straight back. */
const SOON_MS = 10 * 60_000;

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
const pad = (part: number) => String(part).padStart(2, "0");
const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The last date for what is left to the user, or null if it is no real date, is over or is years away. */
export function readLastDate(value: unknown, now = Date.now()): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const day = value.trim();
  const at = new Date(`${day}T00:00:00`);
  if (Number.isNaN(at.getTime()) || dayOf(at) !== day) return null;
  return at.getTime() >= startOfDay(now) && at.getTime() - now <= FURTHEST_DAYS * DAY_MS ? day : null;
}

/** The next time to speak up: the morning before the last date, and then that morning itself. Null once both are over. */
export function remindAt(lastDate: string, now = Date.now()): string | null {
  const times = [DAYS_AHEAD, 0].map((days) => {
    const at = new Date(`${lastDate}T00:00:00`);
    at.setDate(at.getDate() - days);
    return `${dayOf(at)}T${pad(AT_HOUR)}:00:00`;
  });
  return times.find((when) => Date.parse(when) - now > SOON_MS) ?? null;
}

export const isLastDay = (lastDate: string, now = Date.now()) => dayOf(new Date(now)) === lastDate;

type Plan = { add: Pick<Routine, "title" | "details" | "when" | "said" | "from" | "isOnce" | "reminder" | "language" | "step">[]; remove: string[] };
/** Keeps one reminder for every open step with a last date, and none for a step that is done or gone. */
export function planLastDates(tasks: readonly Task[], routines: readonly Pick<Routine, "id" | "step">[], now = Date.now()): Plan {
  const open = tasks.flatMap((task) => {
    const step = task.result?.yourStep;
    return step?.lastDate && task.stepDoneAt === null ? [{ task, text: step.text, lastDate: step.lastDate }] : [];
  });
  return {
    remove: routines.filter(({ step }) => step && !open.some(({ task }) => task.id === step.taskId)).map(({ id }) => id),
    add: open.filter(({ task }) => !routines.some(({ step }) => step?.taskId === task.id)).flatMap(({ task, text, lastDate }) => {
      const when = remindAt(lastDate, now);
      return when ? [{ title: task.title, details: text, when, said: task.note.text, from: task.note.from, isOnce: true, reminder: { person: "", isExact: true }, language: task.note.language, step: { taskId: task.id, lastDate } }] : [];
    }),
  };
}
