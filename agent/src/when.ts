import { Cron } from "croner";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
type Said = { repeat: "now" | "once" | "daily" | "weekdays" | "weekly"; time: string; date: string; weekday: string; inMinutes?: number };

/** Turns a plain time and date into a clock pattern. The model never writes the pattern itself, as it gets those wrong. Null means now. */
export function readWhen({ repeat, time, date, weekday, inMinutes = 0 }: Said, now = Date.now()): { when: string; isOnce: boolean } | null {
  if (inMinutes > 0) return { when: new Date(now + inMinutes * 60_000).toISOString(), isOnce: true };
  const [, hour, minute] = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim()) ?? [];
  if (repeat === "now" || hour === undefined) return null;
  const at = `${Number(minute)} ${Number(hour)} * *`;
  if (repeat === "daily") return { when: `${at} *`, isOnce: false };
  if (repeat === "weekdays") return { when: `${at} 1-5`, isOnce: false };
  if (repeat === "weekly") return WEEKDAYS.includes(weekday) ? { when: `${at} ${WEEKDAYS.indexOf(weekday)}`, isOnce: false } : null;
  const when = `${date.trim()}T${hour.padStart(2, "0")}:${minute}:00`;
  return Date.parse(when) > now ? { when, isOnce: true } : null;
}

const localDate = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
/** A given time is always waited for, even if the model called it "now" or left the day out: then it is the next time the clock says so. */
export function readGivenWhen(given: Said, now = Date.now()) {
  if (!given.time.trim() || (given.repeat !== "now" && !(given.repeat === "once" && !given.date.trim()))) return readWhen(given, now);
  const date = new Date(now);
  const [hour, minute] = given.time.split(":").map(Number);
  if (hour * 60 + minute <= date.getHours() * 60 + date.getMinutes()) date.setDate(date.getDate() + 1);
  return readWhen({ ...given, repeat: "once", date: localDate(date) }, now);
}

/** The coming times of something for later, at most this many. */
export function nextTimes({ when, isOnce }: { when: string; isOnce: boolean }, until: number, most: number, now = Date.now()): number[] {
  if (isOnce) return [Date.parse(when)].filter((at) => at > now && at <= until);
  return new Cron(when, { paused: true }).nextRuns(most, new Date(now)).map((date) => date.getTime()).filter((at) => at <= until);
}
