import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADED } from "./web-file.ts";

const markOf = (path: string) => readFile(path).then((data) => createHash("sha256").update(data).digest("hex"), () => null);

/**
 * The files a job wants to hand over. A copy under a second name is left out, or the user gets the same receipt twice. `fetched` are the
 * ones a website gave, also under a new name.
 */
export async function sortHanded(folder: string, files: readonly string[]): Promise<{ files: string[]; fetched: string[] }> {
  if (files.length === 0) return { files: [], fetched: [] };
  const marked = await Promise.all([...new Set(files)].map(async (file) => ({ file, mark: await markOf(join(folder, file)) })));
  const once = marked.filter(({ mark }, index) => mark === null || marked.findIndex((earlier) => earlier.mark === mark) === index);
  const saved = await readdir(join(folder, DOWNLOADED)).catch(() => [] as string[]);
  const fromWebsites = new Set(await Promise.all(saved.map((name) => markOf(join(folder, DOWNLOADED, name)))));
  return { files: once.map(({ file }) => file), fetched: once.filter(({ mark }) => mark !== null && fromWebsites.has(mark)).map(({ file }) => file) };
}

/** Said once, when several files are handed over and a website gave some of them. */
export const tellPick = (files: readonly string[]) => `Not finished yet: files names ${files.length} files, ${files.map((file) => `“${file}”`).join(", ")}, and the user is sent every one of them. Which did they ask for? “The receipt” is one file. For a bill it is the receipt of the bill's own period, so a newer or older one stays out, however useful it looks. Finish again with only what they asked for in files, and with a summary that starts with it. If they really asked for all of these, finish again just as before.`;
