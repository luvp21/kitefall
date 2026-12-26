import type { splitTasks } from "./split.ts";

type Sided = Pick<Awaited<ReturnType<typeof splitTasks>>["jobs"][number], "doer" | "kind" | "reminder">;
/** Words with which someone keeps work for themselves. Without one, the model made the claim up. */
const CLAIM = /(^|[^\p{L}])(main|mai|khud|myself|i['’]?ll|i will|i['’]?m going to|मैं|ख़ुद|खुद)(?=[^\p{L}\p{M}]|$)/iu;

/** Takes out the work the user said they do themselves. It is never the agent's. A reminder for it still is. */
export function keepOwn<T extends Sided>(message: string, jobs: readonly T[]): { own: T[]; handed: T[] } {
  const isOwn = ({ doer, reminder }: T) => doer === "user" && !reminder && CLAIM.test(message);
  return { own: jobs.filter(isOwn), handed: jobs.filter((job) => !isOwn(job)) };
}

/** What they simply have to do themselves, such as the gym or a call to Papa. An agent could only make up work around it, so it is kept for them instead. */
export function takeErrands<T extends { isErrand: boolean; after: readonly string[]; needs: readonly number[] }>(jobs: readonly T[]): { errands: T[]; rest: T[] } {
  const isAlone = (job: T) => job.isErrand && job.after.length === 0 && job.needs.length === 0;
  return { errands: jobs.filter(isAlone), rest: jobs.filter((job) => !isAlone(job)) };
}

/** For working side by side. What the user said settles it, and only a job they said nothing about is shared out by its kind. */
export function shareOut<T extends Sided>({ own, handed }: { own: readonly T[]; handed: readonly T[] }): { yours: T[]; ours: T[] } {
  const needsPerson = ({ doer, kind }: T) => doer !== "agent" && kind === "person";
  return { yours: [...own, ...handed.filter(needsPerson)], ours: handed.filter((job) => !needsPerson(job)) };
}
