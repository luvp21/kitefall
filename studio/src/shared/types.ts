export type StepKind = "search" | "web" | "press" | "type" | "command" | "file";
export type Step = { kind: StepKind; text: string; at: number };
export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
export type Question = { kind: "approve" | "question" | "takeover"; text: string };
export type Task = {
  id: string; title: string; details: string; note: { id: string; text: string }; tab: { site: string } | null; status: Status;
  steps: Step[]; stepCount?: number; question: Question | null; result: { isDone: boolean; summary: string; details: string; files: string[] } | null;
  addedAt: number; startedAt: number | null; endedAt: number | null;
};
export type Health = { cpu: number; memoryGb: number; totalGb: number; cores: number; canRunCommands: boolean };
export type Order = { id: string; tabId: number; site: string; name: string; args: unknown[] };

export const isOver = ({ status }: Task) => status === "done" || status === "failed" || status === "stopped";
export const isActive = ({ status }: Task) => status === "working" || status === "waiting";
