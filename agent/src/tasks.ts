import type { Rows } from "./batch/typing.ts";
import type { Bench } from "./bench.ts";
import type { Check } from "./crew/checker.ts";
import type { Helper } from "./crew/helpers.ts";
import type { Plan } from "./crew/plan.ts";
import type { HandedTab } from "./handed-tab.ts";
import { tellKeyTrouble } from "./key.ts";
import { type Language, inWords, languageOf } from "./language.ts";
import { readLastDate } from "./last-dates.ts";
import type { Listed } from "./links.ts";
import type { Heard } from "./ways.ts";
import type { Question, Reporter, Result } from "./worker.ts";

const MAX_AT_ONCE = 4;
const KEPT_STEPS = 80;
/** A guess for a job Kitefall hasn't looked at. */

export const stepKinds = ["search", "web", "press", "type", "command", "file", "skill", "plugin", "crew", "you"] as const;
export type StepKind = (typeof stepKinds)[number];

export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
/** The board, the main chat on the phone, and WhatsApp when it runs next to that. */
export const sources = ["laptop", "phone", "whatsapp"] as const;
export type Source = (typeof sources)[number];
export const isFromPhone = (from: Source) => from !== "laptop";
/** The message a task came from. Tasks from one message share it. */
export type Note = { id: string; text: string; from: Source; isSpoken: boolean; /** What they are answered in. */ language: Language };
export type Task = {
  id: string; title: string; details: string; note: Note; tab: HandedTab | null; status: Status; slot: number | null;
  steps: { kind: StepKind; text: string; detail?: string; at: number }[]; bench: Bench | null;
  /** How the lead goes about it, who looks things up for it, and what the checker saw. */
  plan: Plan | null; helpers: readonly Helper[] | null; check: Check | null;
  /** Jobs whose results this one builds on. It starts once they are over. */
  after: readonly string[];
  /** It needs their final result. Otherwise it can also start while they wait for the user, with what they have so far. */
  needsEnd: boolean;
  /** Kitefall was closed in the middle of it. */
  wasCutOff: boolean;
  /** How the user corrected it, if that could hold for later jobs too. They are asked once it is done. */
  offer: Heard | null;
  /** What Kitefall learned to do from it. */
  learned: string | null;
  /** Everything the models read and wrote for it. */
  tokens: number;
  /** Pages it opened for the user, in the order to look at them. */
  list: Listed[] | null;
  /** A list it types into a page, row by row. */
  rows: Rows | null;
  /** How long the user says they have been putting it off, and its last date. */
  putOffDays: number; due: string | null;
  /** Runs by itself on a schedule, so it was never something they put off. */
  isRoutine: boolean;
  /** When the user ticked off the small step that was left to them. */
  stepDoneAt: number | null; question: Question | null; result: Result | null; addedAt: number; startedAt: number | null; endedAt: number | null;
};
export type Work = (task: Task, report: Reporter, signal: AbortSignal) => Promise<Result>;

type Item = { title: string; details: string; putOffDays?: number; due?: string | null; rows?: Rows | null; /** Its number in the message, and the numbers of the jobs it needs. */ key?: number; needs?: readonly number[]; after?: readonly string[]; needsEnd?: boolean };
type From = { said?: string; tab?: HandedTab | null; from?: Source; isSpoken?: boolean; isRoutine?: boolean; language?: Language };
const FRESH = { status: "queued", slot: null, steps: [], bench: null, plan: null, helpers: null, check: null, after: [], needsEnd: false, wasCutOff: false, offer: null, learned: null, tokens: 0, list: null, rows: null, stepDoneAt: null, question: null, result: null, startedAt: null, endedAt: null } satisfies Partial<Task>;

/** The answer to a question that the user went past by saying something new about the job. It is never a yes. */
export const CHANGED = "changed";

export const isOver = ({ status }: Pick<Task, "status">) => status === "done" || status === "failed" || status === "stopped";

/** Runs several tasks side by side and tells listeners whenever anything changes. */
export function createTasks(work: Work, onChange: (tasks: readonly Task[]) => void, past: readonly Task[] = []) {
  let tasks: readonly Task[] = past;
  const answers = new Map<string, (answer: string) => void>();
  const stops = new Map<string, AbortController>();
  /** What the user said about a job while it was going on, until its agent has heard it. */
  const inbox = new Map<string, readonly string[]>();

  const get = (id: string) => tasks.find((task) => task.id === id);
  function change(id: string, update: Partial<Task>) {
    tasks = tasks.map((task) => (task.id === id ? { ...task, ...update } : task));
    onChange(tasks);
  }

  const reporterFor = (id: string, signal: AbortSignal): Reporter => ({
    step: (kind, text, detail) => change(id, { steps: [...(get(id)?.steps ?? []), { kind, text, ...(detail ? { detail } : {}), at: Date.now() }].slice(-KEPT_STEPS) }),
    show: (part) => change(id, { bench: { change: null, checks: null, output: "", pages: null, draft: null, ...get(id)?.bench, ...part } }),
    list: (list) => change(id, { list }),
    rows: (rows) => change(id, { rows }),
    crew: (part) => change(id, part),
    used: (tokens) => change(id, { tokens: (get(id)?.tokens ?? 0) + tokens }),
    hear: () => { const said = inbox.get(id) ?? []; inbox.delete(id); return said; },
    ask: (question, settled) => new Promise((resolve, reject) => {
      const giveUp = () => { answers.delete(id); reject(signal.reason); };
      signal.addEventListener("abort", giveUp, { once: true });
      const take = (answer: string) => {
        signal.removeEventListener("abort", giveUp);
        answers.delete(id);
        change(id, { status: "working", question: null });
        resolve(answer);
      };
      answers.set(id, take);
      void settled?.then((answer) => { if (answers.get(id) === take) take(answer); });
      change(id, { status: "waiting", question });
      startNext();
    }),
  });

  async function start(id: string, slot: number) {
    const stop = new AbortController();
    stops.set(id, stop);
    change(id, { status: "working", slot, startedAt: Date.now() });
    const task = get(id);
    if (!task) return;
    try {
      const result = await work(task, reporterFor(id, stop.signal), stop.signal);
      change(id, { status: result.isDone ? "done" : "failed", result, due: result.yourStep?.lastDate ?? task.due });
    } catch (cause) {
      if (!stop.signal.aborted) console.error(`Task "${task.title}" failed:`, cause);
      change(id, stop.signal.aborted ? { status: "stopped" } : { status: "failed", result: { isDone: false, summary: tellKeyTrouble(cause, task.note.language) ?? inWords(task.note.language, "Something went wrong. Try it once more.", "Kuch gadbad ho gayi. Ek baar phir try karo."), details: "", files: [] } });
    } finally {
      stops.delete(id);
      inbox.delete(id);
      const bench = get(id)?.bench;
      change(id, { ...(bench ? { bench: { ...bench, draft: null } } : {}), question: null, endedAt: Date.now(), slot: null });
      startNext();
    }
  }

  /** A job can't build on something that was never finished. What had ended before it was asked for doesn't matter: the user knew. */
  function blockIfHopeless({ id, after, needsEnd, addedAt, note }: Task) {
    if (!needsEnd) return;
    const lost = after.map(get).find((task) => task && isOver(task) && task.status !== "done" && (task.endedAt ?? 0) >= addedAt);
    if (lost) change(id, { status: "stopped", endedAt: Date.now(), result: { isDone: false, summary: inWords(note.language, `This needed “${lost.title}”, which wasn’t finished.`, `Iske liye “${lost.title}” chahiye tha, jo poora nahi hua.`), details: "", files: [] } });
  }

  /** Nobody has to answer an open question first, just to ask or change something. */
  const isReadyFor = ({ needsEnd }: Task, earlier: Task) => isOver(earlier) || (!needsEnd && earlier.status === "waiting");

  function startNext() {
    tasks.filter(({ status }) => status === "queued").forEach(blockIfHopeless);
    for (const task of tasks.filter((item) => item.status === "queued" && item.after.every((id) => { const needed = get(id); return !needed || isReadyFor(item, needed); }))) {
      // One that waits for the user does nothing, so it keeps nobody else from starting.
      if (tasks.filter(({ status }) => status === "working").length >= MAX_AT_ONCE) return;
      const used = new Set(tasks.map(({ slot }) => slot));
      let slot = 0;
      while (used.has(slot)) slot += 1;
      void start(task.id, slot);
    }
  }

  return {
    list: () => tasks,
    add(items: readonly Item[], { said = "", tab = null, from = "laptop", isSpoken = false, isRoutine = false, language }: From = {}): string[] {
      const note: Note = { id: crypto.randomUUID(), text: said, from, isSpoken, language: language ?? languageOf(said || items[0]?.details || "") };
      const addedAt = Date.now();
      const ids = items.map(() => crypto.randomUUID());
      const idOf = (key: number) => ids[items.findIndex((item) => item.key === key)];
      const added = items.map(({ title, details, putOffDays = 0, due = null, rows = null, needs = [], after = [], needsEnd = needs.length > 0 }, index): Task => ({
        ...FRESH, id: ids[index], title, details, note, tab, putOffDays, due, rows, isRoutine, addedAt, needsEnd, after: [...after, ...needs.map(idOf).filter((id) => id && id !== ids[index])],
      }));
      tasks = [...tasks, ...added];
      onChange(tasks);
      startNext();
      return added.map(({ id }) => id);
    },
    /** Keeps a job that only the user can do. Kitefall never starts it, but it stays on their list until it is ticked. With a last date it comes back in time. */
    leave({ title, details, putOffDays = 0, due = null }: { title: string; details: string; putOffDays?: number; due?: string | null }): string {
      const id = crypto.randomUUID();
      const at = Date.now();
      tasks = [...tasks, {
        ...FRESH, id, title, details, note: { id: crypto.randomUUID(), text: details, from: "laptop", isSpoken: false, language: languageOf(details) }, tab: null, status: "done", putOffDays, due, isRoutine: false,
        result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: details, minutes: 0, lastDate: readLastDate(due) } }, addedAt: at, endedAt: at,
      }];
      onChange(tasks);
      return id;
    },
    /** Keeps something the user just did themselves, so it counts like everything else. */
    keepDone(title: string, putOffDays = 0) { this.tickStep(this.leave({ title, details: title, putOffDays }), true); },
    answer(id: string, answer: string): boolean {
      const resolve = answers.get(id);
      resolve?.(answer);
      return Boolean(resolve);
    },
    /** Passes on what the user says about a job that isn't finished. Its agent hears it before its next move. False if the job is over. */
    tell(id: string, said: string): boolean {
      const task = get(id);
      if (!task || isOver(task)) return false;
      if (task.question?.kind === "question") return this.answer(id, said);
      if (task.status === "queued") { change(id, { details: `${task.details}\n${said}` }); return true; }
      inbox.set(id, [...(inbox.get(id) ?? []), said]);
      reporterFor(id, new AbortController().signal).step("you", `You said: ${said.length > 90 ? `${said.slice(0, 89)}…` : said}`);
      // What it asked about may not even happen any more. If it still does, it asks again.
      this.answer(id, CHANGED);
      return true;
    },
    offer(id: string, offer: Heard) { if (get(id)) change(id, { offer }); },
    /** Takes the offer off the job, for whoever keeps it or drops it. */
    takeOffer(id: string): Heard | null {
      const offer = get(id)?.offer ?? null;
      if (offer) change(id, { offer: null });
      return offer;
    },
    noteLearned(id: string, learned: string) { if (get(id)) change(id, { learned }); },
    /** Picks up a job that was cut off, with everything it had done so far. */
    carryOn(id: string): boolean {
      const task = get(id);
      if (!task?.wasCutOff) return false;
      change(id, { status: "queued", wasCutOff: false, result: null, startedAt: null, endedAt: null, helpers: task.helpers?.filter(({ state }) => state !== "working") ?? null, check: null });
      startNext();
      return true;
    },
    stop(id: string): boolean {
      const task = get(id);
      if (!task || isOver(task)) return false;
      if (task.status === "queued") change(id, { status: "stopped", endedAt: Date.now() });
      stops.get(id)?.abort(new Error("Stopped by the user"));
      return true;
    },
    /** Ticks off the small step that was left to the user, or takes the tick back. */
    tickStep(id: string, isDone: boolean): boolean {
      if (!get(id)?.result?.yourStep) return false;
      change(id, { stepDoneAt: isDone ? Date.now() : null });
      return true;
    },
    /** The user doesn't want to hear about its last date. The step itself stays. */
    stopReminding(id: string) {
      const result = get(id)?.result;
      if (result?.yourStep?.lastDate) change(id, { result: { ...result, yourStep: { ...result.yourStep, lastDate: null } } });
    },
    /** Marks one page of a task's list as seen, or takes the mark back. */
    tickListed(id: string, index: number, isDone: boolean): boolean {
      const list = get(id)?.list;
      if (!list?.[index]) return false;
      change(id, { list: list.map((page, at) => (at === index ? { ...page, doneAt: isDone ? Date.now() : null } : page)) });
      return true;
    },
    /** Does a finished task again from the start. A handed-over tab can't be used twice, so those are given again by hand. */
    again(id: string, from?: Source): boolean {
      const task = get(id);
      if (!task || !isOver(task) || task.tab) return false;
      this.add([{ ...task, rows: null, needs: [] }], { said: task.note.text, language: task.note.language, ...(from ? { from } : {}) });
      return true;
    },
    /** Forgets finished tasks. Tasks that are still going stay. */
    forget(ids: readonly string[]) {
      tasks = tasks.filter((task) => !isOver(task) || !ids.includes(task.id));
      onChange(tasks);
    },
  };
}
export type Tasks = ReturnType<typeof createTasks>;
