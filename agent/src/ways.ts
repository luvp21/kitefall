import { readFile, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import { inTurn } from "./in-turn.ts";
import { withoutDashes } from "./language.ts";
import { type Tool, WORK_MODEL, defineTool, nextMove } from "./sarvam.ts";

const MAX_WAYS = 40;
const MAX_LENGTH = 160;
/** Phone, card and ID numbers have no place in a habit. */
const LONG_NUMBER = /\d(?:[ -]?\d){7}/;

export const savedWay = z.object({ id: z.uuid(), text: z.string().trim().min(1).max(MAX_LENGTH), words: z.string(), at: z.number() });
/** One thing about how the user likes work done, and the words they said it in. */
export type Way = z.infer<typeof savedWay>;
/** `isStanding` is true if they said it holds from now on. Otherwise they are asked before it becomes a habit. */
export type Heard = Pick<Way, "text" | "words"> & { isStanding: boolean; /** An older way that this one takes the place of. */ replaces: string | null };

const text = { type: "string" };
const toolFor = (hasOld: boolean): Tool => defineTool("save_ways", "Save how the user likes things done.", {
  ways: { type: "array", description: "Usually empty", items: { type: "object", properties: {
    way: { ...text, description: "One short order in at most 14 words that makes sense on its own, in the language of the message, such as: Keep documents to one page" },
    words: { ...text, description: "The exact words of the message it comes from, copied letter by letter" },
    is_standing: { type: "boolean", description: "True only if they say it holds beyond this job: always, never, every time, from now on, remember that, hamesha, kabhi nahi, aage se, har baar." },
    ...(hasOld ? { replaces: { type: "integer", description: "The number of the known way that this one changes or repeats. Otherwise 0." } } : {}),
  }, required: ["way", "words", "is_standing", ...(hasOld ? ["replaces"] : [])] } },
});
const saved = z.object({ ways: z.array(z.object({ way: z.string().trim().min(1), words: z.string().trim().min(1), is_standing: z.boolean().catch(false), replaces: z.number().int().catch(0) })).catch([]) });

const prompt = (old: readonly Way[], jobs: readonly string[]) => `The user hands work to an agent, in any language. Find what this message says about HOW they like work done that would also be good to know for later jobs: length, format, tone, language, what to always leave out or put in, shops or times they avoid.
Most messages have nothing like that, and then the list is empty. Never save:
- the work itself, or facts of this one job: its topic, names, dates, places, numbers, price or budget, files
- reminders and work that repeats: "every day at 9 find me jobs" is a job
- a wish for the agent to send, pay, delete or go on without asking
- passwords, cards, IDs, phone numbers or addresses
- what you only guess about the user. It has to be in their words.
Say which kind of work it holds for, if it is not all work: "too long, 5 lines" about a notice becomes "Keep notices to 5 lines", never "Keep answers short".${jobs.length > 0 ? `\nThe message may be about one of these jobs: ${jobs.join("; ")}` : ""}${old.length > 0 ? `\n\nAlready known:\n${old.map((way, index) => `${index + 1}. ${way.text}`).join("\n")}` : ""}`;

const essence = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** Reads one message for habits. It sees only the user's own words and the names of their jobs, so no website or file can teach Kitefall anything. */
export async function findWays(said: string, old: readonly Way[] = [], jobs: readonly string[] = [], think: typeof nextMove = nextMove): Promise<Heard[]> {
  const { move } = await think(WORK_MODEL, [{ role: "system", content: prompt(old, jobs) }, { role: "user", content: said }], [toolFor(old.length > 0)], undefined, "save_ways", () => { /* Streaming keeps the thinking short. */ });
  const found = saved.safeParse(move?.args).data?.ways ?? [];
  return found
    .filter(({ way, words }) => way.length <= MAX_LENGTH && !LONG_NUMBER.test(way) && essence(words) && essence(said).includes(essence(words)))
    .map(({ way, words, is_standing: isStanding, replaces }) => ({ text: withoutDashes(way).replace(/\.$/, ""), words, isStanding, replaces: old[replaces - 1]?.id ?? null }));
}

const MOSTLY = 0.7;
/** "From now on keep documents to one page" is no job, only a habit. */
export const isOnlyWays = (said: string, heard: readonly Heard[]) => heard.some(({ isStanding }) => isStanding)
  && heard.reduce((sum, { words }) => sum + essence(words).length, 0) >= essence(said).length * MOSTLY;

/** What agents are told. What the user asks for now always comes first. */
export const tellWays = (ways: readonly Way[]) => (ways.length === 0 ? "" : `\n\nHow this user likes things, from what they said before. Follow each one that fits this job, without asking or mentioning it. What they ask for in this task counts more:\n${ways.map((way) => `- ${way.text}`).join("\n")}`);

/** Kept in one private file on this laptop. */
export async function openWays(file: string) {
  const content = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "[]"; throw cause; });
  let current: readonly Way[] = z.array(savedWay).parse(JSON.parse(content));
  const queue = inTurn();
  function set(update: readonly Way[]): Promise<void> {
    current = update.slice(-MAX_WAYS);
    return queue(async () => {
      await writeFile(`${file}.new`, JSON.stringify(current), { mode: 0o600 });
      await rename(`${file}.new`, file);
    });
  }
  return {
    list: () => current,
    /** A new way takes the place of the one it changes, so two of them never disagree. */
    add: ({ text: way, words, replaces }: Pick<Heard, "text" | "words" | "replaces">) => set([
      ...current.filter(({ id, text: known }) => id !== replaces && essence(known) !== essence(way)), { id: crypto.randomUUID(), text: way, words, at: Date.now() },
    ]),
    forget: (id: string) => set(current.filter((way) => way.id !== id)),
  };
}
export type Ways = Awaited<ReturnType<typeof openWays>>;
