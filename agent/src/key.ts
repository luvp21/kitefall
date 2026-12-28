import { readFileSync, watchFile } from "node:fs";
import { parseEnv } from "node:util";
import { type Language, inWords } from "./language.ts";
import { isVisit } from "./visit.ts";

const NO_CREDITS = 402;
const NOT_ACCEPTED: readonly number[] = [401, 403];
const LOOKS_EVERY_MS = 2000;

/** Sarvam didn't take the key, or its account is empty. Trying again changes nothing until somebody does something about it. */
export class KeyTrouble extends Error {
  readonly isEmpty: boolean;
  constructor(message: string, isEmpty: boolean) { super(message); this.isEmpty = isEmpty; }
}
/** The error for an answer that wasn't a good one. */
export const refusal = (status: number, message: string): Error =>
  status === NO_CREDITS || NOT_ACCEPTED.includes(status) ? new KeyTrouble(message, status === NO_CREDITS) : new Error(message);

/** What the user can do about it, or null if it was something else. */
export function tellKeyTrouble(cause: unknown, language: Language, isVisiting = isVisit): string | null {
  if (!(cause instanceof KeyTrouble)) return null;
  if (isVisiting) return inWords(language, "This live version is out of credits right now. On your own laptop, Kitefall runs with your own key.", "Is live version ke credits abhi khatam hain. Tumhare laptop pe Kitefall tumhari apni key se chalta hai.");
  return cause.isEmpty
    ? inWords(language, "Your Sarvam credits are used up, so I can’t work right now. Add credits at indus.sarvam.ai/billing, or run “kitefall key” in the terminal to use another key. Then send this again.", "Sarvam ke credits khatam ho gaye, isliye abhi kaam nahi ho sakta. indus.sarvam.ai/billing pe credits daalo, ya terminal me “kitefall key” chala ke doosri key do. Phir ye dobara bhejo.")
    : inWords(language, "Sarvam didn’t accept the key. Run “kitefall key” in the terminal to put in a new one, then send this again.", "Sarvam ne key nahi maani. Terminal me “kitefall key” chala ke nayi key do, phir ye dobara bhejo.");
}

/** A new key in the .env file counts from then on, also for the jobs that are going on. */
export function watchKey(file: string, everyMs = LOOKS_EVERY_MS): void {
  watchFile(file, { interval: everyMs, persistent: false }, () => {
    try {
      const key = parseEnv(readFileSync(file, "utf8")).SARVAM_API_KEY?.trim();
      if (!key || key === process.env.SARVAM_API_KEY) return;
      process.env.SARVAM_API_KEY = key;
      console.log("There is a new Sarvam key, and it is used from now on.");
    } catch (cause) { console.warn("The .env file could not be read:", (cause as Error).message); }
  });
}
