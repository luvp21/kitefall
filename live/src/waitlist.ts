import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";

/** More than this is not people. */
export const MOST_WAITING = 5000;
const WAITS_FOR_TELEGRAM_MS = 10_000;
const entry = z.object({ email: z.string(), wants: z.string(), at: z.number(), isTold: z.boolean() });
type Entry = z.infer<typeof entry>;
export type Tell = (text: string) => Promise<void>;
type Options = { /** Sends the owner a message. Without it, everyone waits in the file until there is one. */ tell?: Tell | undefined; now?: () => number };

const messageOf = ({ email, wants }: Entry, count: number) => `New on the Kitefall waitlist: ${email}${wants ? `\nWould hand over first: ${wants}` : ""}\n${count} waiting now.`;

/** Everyone who asked to be let in, kept in one file. The owner hears about each of them once. */
export async function openWaitlist(file: string, { tell, now = Date.now }: Options = {}) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  let waiting: readonly Entry[] = await readFile(file, "utf8").then((text) => z.array(entry).parse(JSON.parse(text)), (cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return []; throw cause; });
  let last: Promise<unknown> = Promise.resolve();
  /** One change after the other, so that two people at once are both kept. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  }
  async function save(next: readonly Entry[]) {
    await writeFile(`${file}.new`, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(`${file}.new`, file);
    waiting = next;
  }
  /** Tells the owner about everyone they haven't heard of. What fails is tried again the next time. */
  const tellAll = () => inTurn(async () => {
    if (!tell) return;
    for (const one of waiting.filter(({ isTold }) => !isTold)) {
      try { await tell(messageOf(one, waiting.length)); }
      catch (cause) { console.warn("The owner could not be told about the waitlist yet:", (cause as Error).message); return; }
      await save(waiting.map((other) => (other === one ? { ...other, isTold: true } : other)));
    }
  });
  return {
    /** Asking twice keeps one place. False when the list is full. */
    add: async (email: string, wants: string): Promise<boolean> => {
      const isIn = await inTurn(async () => {
        if (waiting.some((one) => one.email.toLowerCase() === email.toLowerCase())) return true;
        if (waiting.length >= MOST_WAITING) return false;
        await save([...waiting, { email, wants, at: now(), isTold: false }]);
        return true;
      });
      void tellAll();
      return isIn;
    },
    tellAll,
  };
}
export type Waitlist = Awaited<ReturnType<typeof openWaitlist>>;

/** Writes to one Telegram chat. What goes wrong never shows the token, which is part of the address. */
export function tellInTelegram(token: string, chat: string, origin = "https://api.telegram.org"): Tell {
  return async (text) => {
    const answer = await fetch(`${origin}/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(WAITS_FOR_TELEGRAM_MS),
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }),
    }).catch(() => { throw new Error("Telegram can't be reached"); });
    if (!answer.ok) throw new Error(`Telegram returned ${answer.status}`);
  };
}
