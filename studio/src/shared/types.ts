export type StepKind = "search" | "web" | "press" | "type" | "command" | "file" | "skill" | "plugin";
export type Later = { id: string; title: string; details: string; isOnce: boolean; next: number | null };
export type Given = { added: number; later: string[]; isMummy: boolean };
export type Sitting = { goal: string; taskId: string | null; endsAt: number; mood: "watching" | "speaking" | "listening" | "resting"; level: number; caught: number; line: string; heard: string; restUntil: number | null };
export type Step = { kind: StepKind; text: string; detail?: string; at: number };
export type Change = { path: string; isNew: boolean; added: number; removed: number; lines: { mark: "same" | "added" | "removed" | "gap"; number: number | null; text: string }[] };
export type Checks = { passed: number; failed: number; tests: { name: string; isPassed: boolean }[] };
export type Bench = { change: Change | null; checks: Checks | null; output: string; pages: { count: number; at: number } | null; draft: string | null };
export type Settings = { isVoiceOn: boolean; checkInAt: string };
export type Detail = { label: string; value: string };
export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
export type Question = { kind: "approve" | "question" | "takeover"; text: string; detail?: string };
export type Task = {
  id: string; title: string; details: string; note: { id: string; text: string; from: "laptop" | "phone" }; tab: { site: string } | null; status: Status;
  steps: Step[]; stepCount?: number; bench: Bench | null; question: Question | null; result: { isDone: boolean; summary: string; details: string; files: string[]; yourStep: { text: string; minutes: number } | null } | null;
  putOffDays: number; due: string | null; stepDoneAt: number | null;
  addedAt: number; startedAt: number | null; endedAt: number | null;
};
export type Health = { cpu: number; memoryGb: number; totalGb: number; cores: number; canRunCommands: boolean };
export type Order = { id: string; tabId: number; site: string; name: string; args: unknown[] };

export const isOver = ({ status }: Task) => status === "done" || status === "failed" || status === "stopped";
/** Done, except for one small thing only the user can do. */
export const hasOpenStep = ({ result, stepDoneAt }: Task) => Boolean(result?.yourStep) && stepDoneAt === null;
/** A job isn't called done while its last step is still open. */
export const shownStatus = (task: Task): Status | "yours" => (task.status === "done" && hasOpenStep(task) ? "yours" : task.status);
export const isActive = ({ status }: Task) => status === "working" || status === "waiting";
