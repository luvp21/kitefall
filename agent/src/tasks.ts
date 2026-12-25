import type { Bench } from "./bench.ts";
import type { HandedTab } from "./handed-tab.ts";
import type { Listed } from "./links.ts";
import type { Question, Reporter, Result } from "./worker.ts";

const MAX_AT_ONCE = 4;
const KEPT_STEPS = 80;
/** A guess for a job Kitefall hasn't looked at. */
const LEFT_MINUTES = 25;

export const stepKinds = ["search", "web", "press", "type", "command", "file", "skill", "plugin"] as const;
export type StepKind = (typeof stepKinds)[number];

export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
export const sources = ["laptop", "phone"] as const;
export type Source = (typeof sources)[number];
/** The message a task came from. Tasks from one message share it. */
export type Note = { id: string; text: string; from: Source; isSpoken: boolean };
export type Task = {
  id: string; title: string; details: string; note: Note; tab: HandedTab | null; status: Status; slot: number | null;
  steps: { kind: StepKind; text: string; detail?: string; at: number }[]; bench: Bench | null;
  /** Pages it opened for the user, in the order to look at them. */
  list: Listed[] | null;
  /** How long the user says they have been putting it off, and its last date. */
  putOffDays: number; due: string | null;
  /** Runs by itself on a schedule, so it was never something they put off. */
  isRoutine: boolean;
  /** When the user ticked off the small step that was left to them. */
  stepDoneAt: number | null; question: Question | null; result: Result | null; addedAt: number; startedAt: number | null; endedAt: number | null;
};
export type Work = (task: Task, report: Reporter, signal: AbortSignal) => Promise<Result>;

export const isOver = ({ status }: Pick<Task, "status">) => status === "done" || status === "failed" || status === "stopped";

/** Runs several tasks side by side and tells listeners whenever anything changes. */
export function createTasks(work: Work, onChange: (tasks: readonly Task[]) => void, past: readonly Task[] = []) {
  let tasks: readonly Task[] = past;
  const answers = new Map<string, (answer: string) => void>();
  const stops = new Map<string, AbortController>();

  const get = (id: string) => tasks.find((task) => task.id === id);
  function change(id: string, update: Partial<Task>) {
    tasks = tasks.map((task) => (task.id === id ? { ...task, ...update } : task));
    onChange(tasks);
  }

  const reporterFor = (id: string, signal: AbortSignal): Reporter => ({
    step: (kind, text, detail) => change(id, { steps: [...(get(id)?.steps ?? []), { kind, text, ...(detail ? { detail } : {}), at: Date.now() }].slice(-KEPT_STEPS) }),
    show: (part) => change(id, { bench: { change: null, checks: null, output: "", pages: null, draft: null, ...get(id)?.bench, ...part } }),
    list: (list) => change(id, { list }),
    ask: (question) => new Promise((resolve, reject) => {
      const giveUp = () => { answers.delete(id); reject(signal.reason); };
      signal.addEventListener("abort", giveUp, { once: true });
      answers.set(id, (answer) => {
        signal.removeEventListener("abort", giveUp);
        answers.delete(id);
        change(id, { status: "working", question: null });
        resolve(answer);
      });
      change(id, { status: "waiting", question });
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
      change(id, { status: result.isDone ? "done" : "failed", result });
    } catch (cause) {
      if (!stop.signal.aborted) console.error(`Task "${task.title}" failed:`, cause);
      change(id, stop.signal.aborted ? { status: "stopped" } : { status: "failed", result: { isDone: false, summary: "Kuch gadbad ho gayi. Ek baar phir try karo.", details: "", files: [] } });
    } finally {
      stops.delete(id);
      const bench = get(id)?.bench;
      change(id, { ...(bench ? { bench: { ...bench, draft: null } } : {}), question: null, endedAt: Date.now(), slot: null });
      startNext();
    }
  }

  function startNext() {
    for (const task of tasks.filter(({ status }) => status === "queued")) {
      const used = new Set(tasks.map(({ slot }) => slot));
      const slot = Array.from({ length: MAX_AT_ONCE }, (_, index) => index).find((index) => !used.has(index));
      if (slot === undefined) return;
      void start(task.id, slot);
    }
  }

  return {
    list: () => tasks,
    add(items: readonly { title: string; details: string; putOffDays?: number; due?: string | null }[], { said = "", tab = null, from = "laptop", isSpoken = false, isRoutine = false }: { said?: string; tab?: HandedTab | null; from?: Source; isSpoken?: boolean; isRoutine?: boolean } = {}): string[] {
      const note = { id: crypto.randomUUID(), text: said, from, isSpoken };
      const addedAt = Date.now();
      const added = items.map(({ title, details, putOffDays = 0, due = null }): Task => ({
        id: crypto.randomUUID(), title, details, note, tab, status: "queued", slot: null, steps: [], bench: null, list: null, putOffDays, due, isRoutine, stepDoneAt: null, question: null, result: null, addedAt, startedAt: null, endedAt: null,
      }));
      tasks = [...tasks, ...added];
      onChange(tasks);
      startNext();
      return added.map(({ id }) => id);
    },
    /** Keeps a job that only the user can do. Kitefall never starts it, but it stays on their list until it is ticked. */
    leave({ title, details, putOffDays = 0, due = null }: { title: string; details: string; putOffDays?: number; due?: string | null }): string {
      const id = crypto.randomUUID();
      const at = Date.now();
      tasks = [...tasks, {
        id, title, details, note: { id: crypto.randomUUID(), text: details, from: "laptop", isSpoken: false }, tab: null, status: "done", slot: null, steps: [], bench: null, list: null, putOffDays, due, isRoutine: false, stepDoneAt: null, question: null,
        result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: details, minutes: LEFT_MINUTES } }, addedAt: at, startedAt: null, endedAt: at,
      }];
      onChange(tasks);
      return id;
    },
    /** Keeps something the user just did themselves, so it counts like everything else. */
    keepDone(title: string) { this.tickStep(this.leave({ title, details: title }), true); },
    answer(id: string, answer: string): boolean {
      const resolve = answers.get(id);
      resolve?.(answer);
      return Boolean(resolve);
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
    /** Marks one page of a task's list as seen, or takes the mark back. */
    tickListed(id: string, index: number, isDone: boolean): boolean {
      const list = get(id)?.list;
      if (!list?.[index]) return false;
      change(id, { list: list.map((page, at) => (at === index ? { ...page, doneAt: isDone ? Date.now() : null } : page)) });
      return true;
    },
    /** Does a finished task again from the start. A handed-over tab can't be used twice, so those are given again by hand. */
    again(id: string): boolean {
      const task = get(id);
      if (!task || !isOver(task) || task.tab) return false;
      this.add([task], { said: task.note.text });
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
