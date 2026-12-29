/** Plays a saved run again. Each job has its own clock, which stops while the job waits for a yes. */
export type StepKind = "search" | "web" | "press" | "type" | "command" | "file";
export type Step = { at: number; kind: StepKind; text: string };
/** `step` is the first step that needed the yes. */
export type Ask = { at: number; step: number; text: string };
export type Job = { id: string; title: string; seconds: number; result: string; steps: Step[]; frames: [at: number, src: string][]; asks: Ask[] };
export type Answer = "yes" | "no";
export type Progress = { time: number; answers: Answer[] };
export type Status = "working" | "waiting" | "done" | "stopped";

export const START: Progress = { time: 0, answers: [] };

const openAsk = (job: Job, { answers }: Progress): Ask | undefined => job.asks[answers.length];
const isRefused = ({ answers }: Progress) => answers.includes("no");

export function advance(job: Job, progress: Progress, seconds: number): Progress {
  if (isRefused(progress)) return progress;
  const limit = openAsk(job, progress)?.at ?? job.seconds;
  const time = Math.min(limit, progress.time + seconds);
  return time === progress.time ? progress : { ...progress, time };
}

export function answer(job: Job, progress: Progress, given: Answer): Progress {
  return statusOf(job, progress) === "waiting" ? { ...progress, answers: [...progress.answers, given] } : progress;
}

export function statusOf(job: Job, progress: Progress): Status {
  if (isRefused(progress)) return "stopped";
  const ask = openAsk(job, progress);
  if (ask && progress.time >= ask.at) return "waiting";
  return progress.time >= job.seconds ? "done" : "working";
}

export const isOver = (status: Status) => status === "done" || status === "stopped";

/** What the job's window shows right now. A step that needs a yes stays hidden until it gets one. */
export function viewOf(job: Job, progress: Progress) {
  const status = statusOf(job, progress);
  const held = status === "waiting" || status === "stopped" ? job.asks[status === "waiting" ? progress.answers.length : progress.answers.length - 1] : undefined;
  return {
    status,
    steps: job.steps.filter((step, index) => step.at <= progress.time && !(held && index >= held.step)),
    frame: job.frames.findLast(([at]) => at <= progress.time)?.[1],
    question: status === "waiting" ? held?.text : undefined,
  };
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
