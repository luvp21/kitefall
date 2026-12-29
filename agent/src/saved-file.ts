import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE } from "./attached.ts";
import { TOLD_DAMAGED, isDamaged } from "./damaged.ts";
import { savesFile } from "./gate.ts";

/** `data` is null for a file that is too big to pass on. */
export type Saved = { name: string; data: Buffer | null };
/** Waits for the file that a press saves. Null if none has come after `beginsMs`. One that has begun gets longer. */
export type WaitForFile = (beginsMs: number, signal?: AbortSignal) => Promise<Saved | null>;

/** A receipt is often put together only once it is asked for. */
const SURELY_BEGINS_MS = 20_000;
/** "Receipt" may be a page as well as a file. */
const MAY_BEGIN_MS = 1500;
/** How long a file that has begun may stand still. As long as it grows, it is waited for. */
const STANDS_STILL_MS = 60_000;
const LONGEST_MS = 10 * 60_000;
const LOOK_MS = 250;
const PAGE_LOOK_MS = 700;
const UNFINISHED = /\.(crdownload|part|partial|download|tmp)$/i;
const MAY_SAVE = /\b(receipt|invoice|pdf|statement|certificate|ticket|bill|csv|excel)\b/i;

/** How long a button's name makes it worth waiting for a file, or null if it says nothing of one. */
export const patienceFor = (label: string): number | null => (savesFile(label) ? SURELY_BEGINS_MS : MAY_SAVE.test(label) ? MAY_BEGIN_MS : null);

/**
 * Call it right before the press. Chrome tells nobody but the user when a file has come, so without this a job looks for it,
 * asks to open their folder, and presses the button again.
 */
export async function expectIn(folder: string): Promise<WaitForFile> {
  const names = () => readdir(folder).catch((): string[] => []);
  const before = new Set(await names());
  return async (beginsMs, signal) => {
    const start = Date.now();
    let sizes: ReadonlyMap<string, number> = new Map();
    for (let until = start + beginsMs; Date.now() < until; await new Promise((done) => setTimeout(done, LOOK_MS))) {
      signal?.throwIfAborted();
      const fresh = (await names()).filter((name) => !before.has(name));
      const whole = fresh.filter((name) => !UNFINISHED.test(name) && !name.startsWith(".") && !fresh.includes(`${name}.crdownload`));
      const now = new Map(await Promise.all(fresh.map(async (name) => [name, await stat(join(folder, name)).then(({ size }) => size, () => 0)] as const)));
      if (fresh.some((name) => now.get(name) !== sizes.get(name))) until = Math.min(start + LONGEST_MS, Date.now() + STANDS_STILL_MS);
      // Only a file that has stopped growing is all there.
      const done = whole.find((name) => now.get(name) && now.get(name) === sizes.get(name));
      if (done) return { name: done, data: (now.get(done) ?? 0) > MAX_FILE ? null : await readFile(join(folder, done)) };
      sizes = now;
    }
    return null;
  };
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Resolves once another page is there, which looks for itself. */
export async function untilLeft(addressNow: () => Promise<string>, before: string, signal: AbortSignal): Promise<void> {
  do { await pause(PAGE_LOOK_MS); signal.throwIfAborted(); } while (await addressNow() === before);
}

type Options = { /** Resolves if the press led to another page, so what it said was a link and no file. */ hasLeft?: (signal: AbortSignal) => Promise<void>; /** Puts it in the work folder and tells where. */ keep: (name: string, data: Buffer) => Promise<string>; step: (what: string) => void; signal?: AbortSignal };
/** "Download receipt" can be the name of a page. Then nobody waits for a file any longer, unless one comes with the page. */
async function waitOrLeave(wait: WaitForFile, patience: number, { hasLeft, signal }: Pick<Options, "hasLeft" | "signal">): Promise<Saved | null | "left"> {
  if (!hasLeft || patience <= MAY_BEGIN_MS) return wait(patience, signal);
  const over = new AbortController();
  const both = AbortSignal.any([over.signal, ...(signal ? [signal] : [])]);
  const file = wait(patience, both);
  file.catch(() => { /* Given up below. */ });
  const page = hasLeft(both).then(() => "left" as const, () => file);
  try {
    const first = await Promise.race([file, page]);
    if (first !== "left") return first;
  } finally { over.abort(); }
  return await wait(MAY_BEGIN_MS, signal) ?? "left";
}
/** Takes what a press saved into the work folder, and tells the agent in words what came of it. */
export async function takeSaved(label: string, wait: WaitForFile, { keep, step, signal, hasLeft }: Options): Promise<{ path: string | null; told: string }> {
  const patience = patienceFor(label);
  const saved = patience === null ? null : await waitOrLeave(wait, patience, { hasLeft, signal });
  if (saved === "left") return { path: null, told: "" };
  if (!saved) return { path: null, told: patience === SURELY_BEGINS_MS ? " But no file has come. Look at the page: it may show the file, or say what is missing. Press it once more at most." : "" };
  if (saved.data && isDamaged(saved.name, saved.data)) {
    step("The website sent that file damaged");
    return { path: null, told: ` A file came, “${saved.name}”, but ${TOLD_DAMAGED}` };
  }
  step(`Got ${saved.name}`);
  const path = saved.data && await keep(saved.name, saved.data).catch(() => null);
  return path
    ? { path, told: ` It saved the file “${saved.name}”. A copy is in the work folder as “${path}”, so don't press it again and don't look for it in the user's folders. If they want the file, name it in files just as it is, without copying or renaming it.` }
    : { path: null, told: ` It saved “${saved.name}” in the user's Downloads folder. It is of a kind or size that can't be copied into the work folder, so tell them where it is.` };
}
