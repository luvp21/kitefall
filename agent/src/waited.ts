import { type Language, inWords } from "./language.ts";
import { isReady } from "./left-to.ts";
import type { Incoming } from "./line.ts";
import { readGivenWhen } from "./routines.ts";
import type { Task } from "./tasks.ts";

/** Older than this, a message was waiting for the laptop: it was closed, asleep or without a connection. */
const WAITED_MS = 2 * 60_000;
const day = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
const dateOf = (time: number) => new Date(time).toLocaleDateString("en-CA");

/** `awakeSince` is when the laptop was opened. Without it, only what is old enough counts. */
export const hasWaited = ({ about, sentAt }: Pick<Incoming, "about" | "sentAt">, now = Date.now(), awakeSince = 0) => !about && (now - sentAt > WAITED_MS || sentAt < awakeSince);

/**
 * "At 8" means 8 o'clock after it was sent. A reminder whose time has passed keeps that time, so it rings at once and asks.
 * Work whose time has passed gets none, which means now.
 */
export function timeFor(job: Parameters<typeof readGivenWhen>[0] & { reminder: unknown }, sentAt: number, now = Date.now()) {
  const time = readGivenWhen(job, sentAt);
  return time?.isOnce && !job.reminder && Date.parse(time.when) <= now ? null : time;
}

/** What the agent has to know about a job that waited. */
export function noteWait({ details, due }: { details: string; due?: string | null }, sentAt: number, now = Date.now()): string {
  const isOtherDay = dateOf(sentAt) !== dateOf(now);
  // A date that was over when they wrote, as on an old bill, is nothing the wait changed. They knew it and want the job done.
  const isTooLate = Boolean(due && due >= dateOf(sentAt) && due < dateOf(now));
  return [
    details,
    isOtherDay && `(Sent on ${day.format(sentAt)}, while the laptop was off. "Today" and "tomorrow" count from that day.)`,
    isTooLate && `(Its last date, ${due}, has passed since then. Before anything else, use ask_user to ask if they still want it.)`,
  ].filter(Boolean).join("\n");
}

/** One line about everything that waited, once all of it is over. */
export function closingWords(tasks: readonly Task[], language: Language): string {
  const count = (isIt: (task: Task) => boolean, english: string, hinglish: string) => { const found = tasks.filter(isIt).length; return found > 0 ? [`${found} ${inWords(language, english, hinglish)}`] : []; };
  const counts = [
    ...count((task) => task.status === "done" && !isReady(task), "done", "ho gaye"),
    ...count(isReady, "ready for your part", "tumhare hisse ke liye taiyaar"),
    ...count((task) => task.status === "failed" || task.status === "stopped", "not finished", "poore nahi hue"),
  ].join(", ");
  const all = tasks.length === 2 ? inWords(language, "Both jobs", "Dono kaam") : inWords(language, `All ${tasks.length} jobs`, `Saare ${tasks.length} kaam`);
  return `${all} ${inWords(language, "that waited for the laptop", "jo laptop ka intezaar kar rahe the")}: ${counts}.`;
}
