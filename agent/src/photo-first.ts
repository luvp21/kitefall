import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { withFiles } from "./attached.ts";
import type { Choices, Incoming } from "./line.ts";

/** A message in words, with its files in the work folder. */
export type Message = { text: string; files: readonly string[]; isSpoken: boolean; /** Only what they said themselves, if there is more in the text. */ own?: string };

const MINUTE = 60_000;
/** When to ask again what to do with a photo. After the last one it waits in silence, and "status" still names it. */
const ASK_AGAIN_MS = [2 * MINUTE, 10 * MINUTE, 60 * MINUTE] as const;
/** What the buttons under the question say. */
export const SEE = "see", LEAVE = "leave";
/** In reply to "What should I do with it?" */
const LEAVES = new Set(["nothing", "nothing now", "leave it", "forget it", "skip", "skip it", "ignore it", "kuch nahi", "kuch nahin", "chhodo", "chhod do", "jaane do", "rehne do", "कुछ नहीं", "छोड़ो", "छोड़ दो", "रहने दो", "जाने दो"]);
const PICTURE = /\.(jpe?g|png|webp|bmp|gif|tiff?)$/i;

/** A photo or a file without a word. */
export const isBare = ({ hasFiles, text }: Incoming) => Boolean(hasFiles) && !text.trim();
export const saysLeave = (plainText: string) => LEAVES.has(plainText);
/** The photo and the words for it, as one message. */
export const together = (files: readonly string[], { text, isSpoken, own = text }: Message): Message => ({ text: withFiles(text, files), files, isSpoken, own });

type Words = (english: string, hinglish: string) => string;
/** Asks what to do. `isAgain` says that nothing was started in the meantime. */
export function askWhat(files: readonly string[], isAgain: boolean, words: Words): string {
  const isPicture = files.every((file) => PICTURE.test(file));
  const [thing, cheez] = files.length > 1 ? [`${files.length} ${isPicture ? "photos" : "files"}`, `${files.length} ${isPicture ? "photo" : "file"}`] : isPicture ? ["photo", "photo"] : ["file", "file"];
  if (!isAgain) return files.length > 1 ? words(`Got it, that makes ${thing}. What should I do with them?`, `Mil gaya, ab ${cheez} ho gaye. Inka kya karna hai?`) : words("Got it. What should I do with it?", "Mil gaya. Iska kya karna hai?");
  return words(`What should I do with the ${thing} you sent? I haven’t started anything yet.`, `Tumne jo ${cheez} bheja tha, uska kya karna hai? Maine abhi kuch shuru nahi kiya.`);
}
export const photoChoices = (about: string, words: Words): Choices => ({ about, list: [{ label: words("See what it needs", "Khud dekh lo"), say: SEE }, { label: words("Leave it", "Rehne do"), say: LEAVE }] });

const saved = z.object({ files: z.array(z.string()) });
/** Remembers the photos that wait, so they are still asked about after a restart. */
export function openWaiting(file: string) {
  return {
    load: () => readFile(file, "utf8").then((text) => saved.parse(JSON.parse(text)).files, (cause) => { if (cause.code !== "ENOENT") console.warn("The photos that wait could not be read:", cause.message); return []; }),
    save: (files: readonly string[]) => writeFile(file, JSON.stringify({ files }), { mode: 0o600 }),
  };
}
export type Waiting = ReturnType<typeof openWaiting>;

type Options = { /** Asks once more. False if this is not the moment, such as while something else is being asked. */ askAgain: (files: readonly string[]) => boolean; store?: Waiting; againMs?: readonly number[] };
/** Keeps photos that came without a word until the user says what to do with them. Nothing is ever started without that. */
export function createPhotoFirst({ askAgain, store, againMs = ASK_AGAIN_MS }: Options) {
  let files: readonly string[] = [];
  let timer: NodeJS.Timeout | undefined;
  let times = 0;
  const keep = (next: readonly string[]) => { files = next; void store?.save(next).catch((cause) => console.error("The photos that wait could not be saved:", cause.message)); };
  function wait() {
    clearTimeout(timer);
    if (files.length === 0 || times >= againMs.length) return;
    timer = setTimeout(() => { if (askAgain(files)) times += 1; wait(); }, againMs[times]);
    timer.unref();
  }
  return {
    files: () => files,
    isHolding: () => files.length > 0,
    /** Returns everything that waits now. */
    hold(more: readonly string[]) { keep([...files, ...more]); times = 0; wait(); return files; },
    /** They wait no longer. Returns what waited. */
    release() { const now = files; clearTimeout(timer); if (now.length > 0) keep([]); return now; },
    async start() { const before = await store?.load() ?? []; if (before.length > 0) { files = [...before, ...files]; wait(); } },
    stop: () => clearTimeout(timer),
  };
}
