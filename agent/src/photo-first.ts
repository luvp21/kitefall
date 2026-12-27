import { withFiles } from "./attached.ts";
import type { Incoming } from "./line.ts";

/** A message in words, with its files in the work folder. */
export type Message = { text: string; files: readonly string[]; isSpoken: boolean; /** Only what they said themselves, if there is more in the text. */ own?: string };

/** Saying what to do with a photo takes a moment, above all in a voice note. The photo is read in that time. */
const WORDS_WITHIN_MS = 15_000;
/** While the laptop was off, the times tell what belonged together. */
const IN_ONE_BREATH_MS = 90_000;

/** A photo or a file without a word. */
export const isBare = ({ hasFiles, text }: Incoming) => Boolean(hasFiles) && !text.trim();
/** Whether what comes right after a photo may say what to do with it. */
const isAboutIt = ({ hasFiles, about, command }: Incoming) => !hasFiles && !about && !command;

/** The photo and the words after it, as one message. */
export function together(photo: Message | null, words: Message | null): Message | null {
  if (!photo || !words) return words ?? photo;
  return { text: withFiles(words.text, photo.files), files: photo.files, isSpoken: words.isSpoken, own: words.own ?? words.text };
}

/** For each message that waited: the photo right before it that it is about, or null. */
export function photoBefore(all: readonly Incoming[], index: number): Incoming | null {
  const [before, now] = [all[index - 1], all[index]];
  return before && isBare(before) && isAboutIt(now) && now.sentAt - before.sentAt <= IN_ONE_BREATH_MS ? before : null;
}

type Options = { read: (incoming: Incoming) => Promise<Message | null>; /** Its time is up, so it is a job without words. */ onAlone: (photo: Incoming, message: Message | null) => void; waitMs?: number };
/** Keeps a photo that came without a word for a moment, so the words after it don't become a second job about the same photo. */
export function createPhotoFirst({ read, onAlone, waitMs = WORDS_WITHIN_MS }: Options) {
  let held: { photo: Incoming; message: Promise<Message | null>; timer: NodeJS.Timeout } | null = null;
  const take = () => { const now = held; held = null; clearTimeout(now?.timer); return now; };
  async function letGo() { const now = take(); if (now) onAlone(now.photo, await now.message); }

  return {
    isHolding: () => held !== null,
    /** Reads it right away. Another photo that was waiting goes on alone. */
    async hold(photo: Incoming) {
      await letGo();
      held = { photo, message: read(photo).catch(() => null), timer: setTimeout(() => void letGo(), waitMs) };
    },
    letGo,
    /** The photo these words are about, which is then no longer waiting. */
    async joining(words: Incoming): Promise<{ photo: Incoming; message: Message | null } | null> {
      const now = isAboutIt(words) ? take() : null;
      return now && { photo: now.photo, message: await now.message };
    },
    drop: () => take()?.photo ?? null,
  };
}
