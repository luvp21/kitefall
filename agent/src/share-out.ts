import type { splitTasks } from "./split.ts";

type Sided = Pick<Awaited<ReturnType<typeof splitTasks>>["jobs"][number], "doer" | "kind" | "reminder">;
/** Words with which someone keeps work for themselves. Without one, the model made the claim up. */
const CLAIM = /(^|[^\p{L}])(main|mai|khud|myself|i['’]?ll|i will|i['’]?m going to|मैं|ख़ुद|खुद)(?=[^\p{L}\p{M}]|$)/iu;

/** Takes out the work the user said they do themselves. It is never the agent's. A reminder for it still is. */
export function keepOwn<T extends Sided>(message: string, jobs: readonly T[]): { own: T[]; handed: T[] } {
  const isOwn = ({ doer, reminder }: T) => doer === "user" && !reminder && CLAIM.test(message);
  return { own: jobs.filter(isOwn), handed: jobs.filter((job) => !isOwn(job)) };
}

/** For working side by side. What the user said settles it, and only a job they said nothing about is shared out by its kind. */
export function shareOut<T extends Sided>({ own, handed }: { own: readonly T[]; handed: readonly T[] }): { yours: T[]; ours: T[] } {
  const needsPerson = ({ doer, kind }: T) => doer !== "agent" && kind === "person";
  return { yours: [...own, ...handed.filter(needsPerson)], ours: handed.filter((job) => !needsPerson(job)) };
}
