import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LEFT_KINDS } from "./left-to.ts";
import { savedRows } from "./batch/typing.ts";
import { z } from "zod";
import { handedTab } from "./handed-tab.ts";
import { lineMarks } from "./bench.ts";
import { savedCheck } from "./crew/checker.ts";
import { savedHelper } from "./crew/helpers.ts";
import { savedPlan } from "./crew/plan.ts";
import { LANGUAGES, languageOf } from "./language.ts";
import { listed } from "./links.ts";
import { type Task, isOver, sources, stepKinds } from "./tasks.ts";

const KEPT_TASKS = 500;
const SAVE_AFTER_MS = 400;
const OWNER_ONLY = 0o600;
const UUID_LENGTH = 36;

const savedBench = z.object({
  change: z.object({
    path: z.string(), isNew: z.boolean(), added: z.number(), removed: z.number(),
    lines: z.array(z.object({ mark: z.enum(lineMarks), number: z.number().nullable(), text: z.string() })),
  }).nullable(),
  checks: z.object({ passed: z.number(), failed: z.number(), tests: z.array(z.object({ name: z.string(), isPassed: z.boolean() })) }).nullable(),
  output: z.string(),
  pages: z.object({ count: z.number(), at: z.number() }).nullable().default(null),
  draft: z.string().nullable().default(null).transform(() => null),
});
const savedTask = z.object({
  id: z.uuid(), title: z.string(), details: z.string(), note: z.object({ id: z.uuid(), text: z.string(), from: z.enum(sources).default("laptop"), isSpoken: z.boolean().default(false), language: z.enum(LANGUAGES).optional() }).transform((note) => ({ ...note, language: note.language ?? languageOf(note.text) })), tab: handedTab.nullable(),
  status: z.enum(["queued", "working", "waiting", "done", "failed", "stopped"]), slot: z.number().nullable(),
  steps: z.array(z.object({ kind: z.enum(stepKinds), text: z.string(), detail: z.string().optional(), at: z.number() })),
  bench: savedBench.nullable().default(null),
  list: z.array(listed).nullable().default(null),
  rows: savedRows.nullable().default(null),
  plan: savedPlan.nullable().default(null), helpers: z.array(savedHelper).nullable().default(null), check: savedCheck.nullable().default(null),
  after: z.array(z.string()).default([]), needsEnd: z.boolean().default(false), wasCutOff: z.boolean().default(false), offer: z.object({ text: z.string(), words: z.string(), isStanding: z.boolean(), replaces: z.string().nullable() }).nullable().default(null), learned: z.string().nullable().default(null), tokens: z.number().default(0),
  question: z.unknown(), result: z.object({ isDone: z.boolean(), summary: z.string(), details: z.string().default(""), files: z.array(z.string()), yourStep: z.object({ text: z.string(), minutes: z.number(), lastDate: z.string().nullable().default(null), kind: z.enum(LEFT_KINDS).default("other") }).nullable().default(null) }).nullable(),
  putOffDays: z.number().default(0), due: z.string().nullable().default(null), stepDoneAt: z.number().nullable().default(null), isRoutine: z.boolean().default(false),
  addedAt: z.number(), startedAt: z.number().nullable(), endedAt: z.number().nullable(),
});

/** What was still going on when Kitefall closed is marked as stopped, so it doesn't look busy forever, and as cut off, so it can be picked up again. */
const settle = (task: z.infer<typeof savedTask>): Task => {
  const isFinished = isOver(task);
  return { ...task, slot: null, question: null, status: isFinished ? task.status : "stopped", wasCutOff: isFinished ? task.wasCutOff : true, endedAt: task.endedAt ?? task.steps.at(-1)?.at ?? task.addedAt };
};

/** Keeps every task and the last picture of its window in one private folder on this laptop. */
export async function openHistory(folder: string) {
  const file = join(folder, "tasks.json");
  const pictures = join(folder, "pictures");
  const pages = join(folder, "pages");
  await Promise.all([pictures, pages].map((path) => mkdir(path, { recursive: true, mode: 0o700 })));
  const pictureOf = (id: string) => join(pictures, `${id}.jpg`);
  const pageOf = (id: string, number: number) => join(pages, `${id}-${number}.jpg`);
  const isId = (id: string) => z.uuid().safeParse(id).success;

  async function load(): Promise<Task[]> {
    const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "[]"; throw cause; });
    try {
      return z.array(savedTask).parse(JSON.parse(text)).map(settle);
    } catch (cause) {
      const aside = `${file}.unreadable-${Date.now()}`;
      await rename(file, aside);
      console.error(`The saved tasks could not be read. They were kept in ${aside}.`, cause);
      return [];
    }
  }

  let latest: readonly Task[] | null = null;
  let isClosed = false;
  let timer: NodeJS.Timeout | null = null;
  let saving: Promise<void> = Promise.resolve();

  function write(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    const tasks = latest?.slice(-KEPT_TASKS);
    latest = null;
    if (!tasks) return saving;
    saving = saving.then(async () => {
      // Written next to the old file and then swapped, so a crash can't leave half a file.
      await writeFile(`${file}.new`, JSON.stringify(tasks), { mode: OWNER_ONLY });
      await rename(`${file}.new`, file);
      const kept = new Set(tasks.map(({ id }) => id));
      await Promise.all([pictures, pages].map(async (path) => Promise.all((await readdir(path)).filter((name) => !kept.has(name.slice(0, UUID_LENGTH))).map((name) => rm(join(path, name), { force: true })))));
    }).catch((cause) => console.error("The tasks could not be saved:", cause));
    return saving;
  }

  return {
    past: await load(),
    save(tasks: readonly Task[]) {
      if (isClosed) return;
      latest = tasks;
      timer ??= setTimeout(() => void write(), SAVE_AFTER_MS);
    },
    /** Saves whatever is still waiting to be written. */
    flush: write,
    /** Saves everything as it is now and keeps nothing after that. What is stopped by closing stays marked as going on, so it is picked up next time. */
    close(): Promise<void> { isClosed = true; return write(); },
    savePicture: (id: string, picture: Buffer) => writeFile(pictureOf(id), picture, { mode: OWNER_ONLY }),
    picture: async (id: string): Promise<Buffer | null> => (isId(id) ? readFile(pictureOf(id)).catch(() => null) : null),
    savePages: async (id: string, list: readonly Buffer[]) => { await Promise.all(list.map((page, index) => writeFile(pageOf(id, index), page, { mode: OWNER_ONLY }))); },
    page: async (id: string, number: number): Promise<Buffer | null> => (isId(id) && Number.isInteger(number) ? readFile(pageOf(id, number)).catch(() => null) : null),
  };
}
export type History = Awaited<ReturnType<typeof openHistory>>;
