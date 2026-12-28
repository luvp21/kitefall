import { z } from "zod";

const LAST_STEPS = 40;

const step = z.object({ kind: z.string(), text: z.string(), at: z.number() });
const taskShape = z.object({
  id: z.string(), title: z.string(), status: z.enum(["queued", "working", "waiting", "done", "failed", "stopped"]),
  note: z.object({ from: z.string() }), steps: z.array(step), startedAt: z.number().nullable(), endedAt: z.number().nullable(),
  question: z.object({ kind: z.enum(["approve", "question", "takeover"]), text: z.string(), detail: z.string().optional() }).nullable(),
  result: z.object({
    isDone: z.boolean(), summary: z.string(), details: z.string(), files: z.array(z.string()),
    yourStep: z.object({ text: z.string(), kind: z.string().optional() }).nullish(),
  }).nullable(),
  check: z.object({ state: z.string() }).nullable(),
});
export const taskList = z.array(taskShape);
export type Task = z.infer<typeof taskShape>;

/** One job as the page sees it. Whatever else the agent knows stays behind. */
export type Job = {
  id: string; title: string; status: Task["status"]; isFromPhone: boolean; steps: { kind: string; text: string; at: number }[];
  startedAt: number | null; endedAt: number | null; question: Task["question"]; isChecked: boolean;
  result: { isDone: boolean; summary: string; details: string; files: string[]; left: { text: string; kind: string } | null } | null;
};

/** The agent leaves the steps out once a job is over, so the ones seen before are kept. */
export function jobOf({ id, title, status, note, steps, startedAt, endedAt, question, result, check }: Task, before?: Job): Job {
  const seen = steps.filter(({ text }, index) => text !== steps[index + 1]?.text).slice(-LAST_STEPS);
  return {
    id, title, status, isFromPhone: note.from !== "laptop", steps: seen.length > 0 ? seen : before?.steps ?? [],
    startedAt, endedAt, question, isChecked: check?.state === "passed",
    result: result && {
      isDone: result.isDone, summary: result.summary, details: result.details, files: result.files,
      left: result.yourStep ? { text: result.yourStep.text, kind: result.yourStep.kind ?? "other" } : null,
    },
  };
}
