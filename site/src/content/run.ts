import type { Job } from "@/lib/replay";
import run from "./run.json";

export const jobs: Job[] = (run as unknown as Omit<Job, "asks">[]).map((job) => ({ ...job, asks: [] }));
export const findJob = (id: string) => jobs.find((job) => job.id === id);
/** The moment that says most about each job. Its last window is often a dull one. */
const COVER_AT: Record<string, number> = { laptops: 41, passport: 88, train: 33 };
export const coverTime = ({ id, seconds }: Job) => COVER_AT[id] ?? seconds;
export const frameAt = (job: Job, time: number) => (job.frames.findLast(([at]) => at <= time) ?? job.frames[0])[1];
export const coverOf = (job: Job) => frameAt(job, coverTime(job));
