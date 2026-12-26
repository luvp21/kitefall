import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";

const HOUR_MS = 60 * 60_000;
/** Prices change within the day. What a website says about itself hardly does. */
const KEPT_MS = { web: 24 * HOUR_MS, products: 3 * HOUR_MS } as const;
const MOST_KEPT = 200;
export type Kind = keyof typeof KEPT_MS;

const saved = z.array(z.object({ kind: z.enum(["web", "products"]), query: z.string(), at: z.number(), found: z.string() }));
type Kept = z.infer<typeof saved>[number];
const plain = (query: string) => query.toLowerCase().replace(/\s+/g, " ").trim();

/** Remembers what a search found, so asking the same again later in the day doesn't use up another one. */
export function createKeptSearches(file: string, now = Date.now) {
  let kept: Promise<readonly Kept[]> | null = null;
  let turn: Promise<unknown> = Promise.resolve();
  const isFresh = ({ kind, at }: Kept) => now() - at < KEPT_MS[kind];
  // A missing or broken file only means that nothing is known yet.
  const all = () => (kept ??= readFile(file, "utf8").then((text) => saved.parse(JSON.parse(text)), () => []).catch(() => []));

  async function write(list: readonly Kept[]) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(`${file}.new`, JSON.stringify(list), { mode: 0o600 });
    await rename(`${file}.new`, file);
  }
  return {
    find: async (query: string, kind: Kind): Promise<string | null> => (await all()).find((one) => one.kind === kind && one.query === plain(query) && isFresh(one))?.found ?? null,
    async keep(query: string, kind: Kind, found: string): Promise<void> {
      const before = await all();
      const next = [...before.filter((one) => isFresh(one) && !(one.kind === kind && one.query === plain(query))), { kind, query: plain(query), at: now(), found }].slice(-MOST_KEPT);
      kept = Promise.resolve(next);
      turn = turn.then(() => write(next)).catch((cause: Error) => console.warn("A search could not be kept:", cause.message));
      await turn;
    },
  };
}
