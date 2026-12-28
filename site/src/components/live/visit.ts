export type Job = {
  id: string; title: string; status: "queued" | "working" | "waiting" | "done" | "failed" | "stopped"; isFromPhone: boolean;
  steps: { kind: string; text: string; at: number }[]; startedAt: number | null; endedAt: number | null; isChecked: boolean;
  question: { kind: "approve" | "question" | "takeover"; text: string; detail?: string } | null;
  result: { isDone: boolean; summary: string; details: string; files: string[]; left: { text: string; kind: string } | null } | null;
};
export type Visit = { jobs: Job[]; phone: { link: string | null; isConnected: boolean }; endsAt: number; tasksLeft: number };

export const isOver = ({ status }: Job) => status === "done" || status === "failed" || status === "stopped";
/** What the label says. A job with something left for the user is never called done. */
export function labelOf(job: Job): string {
  if (job.status === "done") return job.result?.left ? "One step is yours" : "Done";
  return { queued: "Starting", working: "Working", waiting: "Waiting for you", failed: "Not finished", stopped: "Stopped" }[job.status];
}
export const clock = (ms: number) => { const seconds = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; };
export const minutesUntil = (at: number, now: number) => Math.max(1, Math.ceil((at - now) / 60_000));

export type Piece = { text: string; href?: string };
export type Block = { isItem: boolean; pieces: Piece[] };
const LINK = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/;
/** The agent's words as plain paragraphs, points and links. Nothing in them is ever run or loaded. */
export function blocksOf(text: string): Block[] {
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const isItem = /^([-*•]|\d+[.)])\s+/.test(line);
    const words = line.replace(/^([-*•]|#+)\s+/, "").replaceAll("**", "");
    const pieces = words.split(LINK).filter(Boolean).map((part): Piece => (LINK.test(part) && URL.canParse(part) ? { text: new URL(part).hostname.replace(/^www\./, ""), href: part } : { text: part }));
    return { isItem, pieces };
  });
}
