import type { Moment, Task } from "./types";

export function clock(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export const waitsFor = (moment: Moment, isOnce: boolean) => `${isOnce ? "When" : "Every time"} you ${moment.kind === "site" ? `open ${moment.name}` : isOnce ? "are back" : "come back"}`;
export const timeTaken = ({ startedAt, endedAt }: Task, now = Date.now()) => (startedAt ? (endedAt ?? now) - startedAt : 0);

const DAY_MS = 86_400_000;
const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);
export function when(at: number, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return `${new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${time}`;
}
export function longTime(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ${minutes % 60} min`;
}
/** How soon after the laptop was opened everything was over. Seconds say more as long as there are only a few. */
export const soonAfter = (ms: number) => `Finished ${ms < 120_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : longTime(ms)} after you opened the laptop.`;
/** How long a video is. */
export function lengthOf(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours > 0 && `${hours} h`, (rest > 0 || hours === 0) && `${rest} min`].filter(Boolean).join(" ");
}
const NEXT = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const comingUp = (at: number) => NEXT.format(at);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** 21 days as "3 weeks", the way people say it. */
export function putOff(days: number): string {
  if (days >= 365) return plural(Math.round(days / 365), "year");
  if (days >= 60) return plural(Math.round(days / 30), "month");
  if (days >= 14) return plural(Math.round(days / 7), "week");
  return plural(days, "day");
}
/** Whether there is still a morning left before the day in front of it. */
export const canRemind = (lastDate: string | null, now = Date.now()) => lastDate !== null && Date.parse(`${lastDate}T00:00`) - startOfDay(now) >= 2 * DAY_MS;
/** How near the last date is. Null once it no longer matters. */
export function dueIn(due: string | null, now = Date.now()): string | null {
  if (!due) return null;
  const days = Math.round((startOfDay(Date.parse(`${due}T00:00`)) - startOfDay(now)) / DAY_MS);
  if (days < 0) return "Past its last date";
  if (days === 0) return "Last date today";
  return days === 1 ? "Last date tomorrow" : `Last date in ${days} days`;
}
