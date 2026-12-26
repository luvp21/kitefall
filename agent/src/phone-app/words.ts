import { createHash } from "node:crypto";
import type { Question } from "../worker.ts";

const DAY_MS = 86_400_000;
const MINUTE = 60_000;
const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const NEXT = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const cutTo = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);
export const countOf = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
export function when(at: number, now = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  const date = days === 0 ? "Today" : days === 1 ? "Yesterday" : day.format(at);
  return `${date}, ${time.format(at)}`;
}
export const comingUp = (at: number) => NEXT.format(at);
/** Only whole minutes, or a page would change every second. */
export function howLong(ms: number): string {
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 1) return "under a minute";
  return minutes < 60 ? countOf(minutes, "minute") : `${countOf(Math.floor(minutes / 60), "hour")} ${minutes % 60} min`;
}

/** A short name for something that has none, as a button can only carry 64 bytes. */
export const tagOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);
/** An answer only counts for the question it was given to, word for word. */
export const questionTag = ({ kind, text, detail = "" }: Question) => tagOf(`${kind}\n${text}\n${detail}`);

/** "7:30 pm", "19:30" or "9 am" as "19:30". Null if it is no time. */
export function readTime(text: string): string | null {
  const [, hours, minutes = "00", half] = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*$/i.exec(text) ?? [];
  if (!hours || (minutes === "00" && !half && !/[:.]/.test(text))) return null;
  const isPm = half?.toLowerCase() === "pm";
  if (half && (Number(hours) < 1 || Number(hours) > 12)) return null;
  const hour = half ? (Number(hours) % 12) + (isPm ? 12 : 0) : Number(hours);
  return hour < 24 && Number(minutes) < 60 ? `${String(hour).padStart(2, "0")}:${minutes}` : null;
}
/** "19:30" the way the user reads it. */
export const clockWords = (at: string) => { const [hour, minute] = at.split(":").map(Number); return time.format(new Date(2000, 0, 1, hour, minute)); };
