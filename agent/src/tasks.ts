import type { HandedTab } from "./handed-tab.ts";
import type { Question, Reporter, Result } from "./worker.ts";

const MAX_AT_ONCE = 4;
const KEPT_STEPS = 80;

export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
export type Task = {
  id: string; title: string; details: string; tab: HandedTab | null; status: Status; slot: number | null;
  steps: { text: string; at: number }[]; question: Question | null; result: Result | null; startedAt: number | null; endedAt: number | null;
};
export type Work = (task: Task, report: Reporter, signal: AbortSignal) => Promise<Result>;

const isOver = ({ status }: Task) => status === "done" || status === "failed" || status === "stopped";

/** Runs several tasks side by side and tells listeners whenever anything changes. */
export function createTasks(work: Work, onChange: (tasks: readonly Task[]) => void) {
  let tasks: readonly Task[] = [];
  const answers = new Map<string, (answer: string) => void>();
  const stops = new Map<string, AbortController>();

  const get = (id: string) => tasks.find((task) => task.id === id);
  function change(id: string, update: Partial<Task>) {
    tasks = tasks.map((task) => (task.id === id ? { ...task, ...update } : task));
    onChange(tasks);
  }

  const reporterFor = (id: string, signal: AbortSignal): Reporter => ({
    step: (text) => change(id, { steps: [...(get(id)?.steps ?? []), { text, at: Date.now() }].slice(-KEPT_STEPS) }),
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
      change(id, stop.signal.aborted ? { status: "stopped" } : { status: "failed", result: { isDone: false, summary: "Kuch gadbad ho gayi. Dobara try karo.", files: [] } });
    } finally {
      stops.delete(id);
      change(id, { question: null, endedAt: Date.now(), slot: null });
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
    add(items: readonly { title: string; details: string }[], tab: HandedTab | null = null): string[] {
      const added = items.map(({ title, details }): Task => ({
        id: crypto.randomUUID(), title, details, tab, status: "queued", slot: null, steps: [], question: null, result: null, startedAt: null, endedAt: null,
      }));
      tasks = [...tasks, ...added];
      onChange(tasks);
      startNext();
      return added.map(({ id }) => id);
    },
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
    clearFinished() {
      tasks = tasks.filter((task) => !isOver(task));
      onChange(tasks);
    },
  };
}
export type Tasks = ReturnType<typeof createTasks>;
