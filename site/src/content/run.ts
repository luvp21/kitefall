import type { Ask, Job } from "@/lib/replay";
import run from "./run.json";

/** Where this run stopped for a yes, and the step each yes allowed. */
const ASKS: Record<string, Ask[]> = {
  form: [
    { at: 17, step: 8, text: "Tick “I confirm the details are correct”?" },
    { at: 24, step: 11, text: "Submit the form with “Submit application”?" },
  ],
};
/** The part of the note each job came from. */
export const PHRASES: Record<string, string> = {
  form: "Internship ka form bhar do", laptops: "50 hazaar ke andar laptop compare karo", passport: "Passport renew ke documents", train: "Mumbai se Goa ki sabse fast train",
};

export const jobs: Job[] = (run as unknown as Omit<Job, "asks">[]).map((job) => ({ ...job, asks: ASKS[job.id] ?? [] }));
export const findJob = (id: string) => jobs.find((job) => job.id === id);
/** The moment that says most about each job. Its last window is often a dull one. */
const COVER_AT: Record<string, number> = { form: 16.9, laptops: 41, passport: 88, train: 33 };
export const coverTime = ({ id, seconds }: Job) => COVER_AT[id] ?? seconds;
export const frameAt = (job: Job, time: number) => (job.frames.findLast(([at]) => at <= time) ?? job.frames[0])[1];
export const coverOf = (job: Job) => frameAt(job, coverTime(job));
