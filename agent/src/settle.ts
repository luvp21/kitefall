import { type Task, isOver } from "./tasks.ts";

const isSettled = (task: Task) => isOver(task) || task.status === "waiting";
const stateOf = ({ status, question }: Task) => `${status} ${question?.text ?? ""}`;

/** Whether the user has answered a question since, so asking for that answer out loud would be wrong. */
export const hasMovedOn = (news: readonly Task[], now: readonly Task[]) =>
  news.some((task) => task.question !== null && now.find(({ id }) => id === task.id)?.question?.text !== task.question.text);

/** Two results this close together are heard as one. */
const NEAR_MS = 20_000;
/** Lets one result after another be told, and says for each whether another one was told right before it. */
export function createTellings(nearMs = NEAR_MS, now = Date.now) {
  let turn: Promise<unknown> = Promise.resolve();
  let lastAt = -Infinity;
  return (tell: (isAlone: boolean) => Promise<boolean>): Promise<void> => {
    const told = turn.then(async () => { if (await tell(now() - lastAt > nearMs)) lastAt = now(); });
    turn = told.catch(() => { /* Whoever asked hears about it. */ });
    return told;
  };
}

/** Speaks up once every job from one message is either over or needs the user, instead of after each one. */
export function watchSettled(onSettled: (all: Task[], news: Task[]) => void, past: readonly Task[] = []) {
  let told: ReadonlyMap<string, string> = new Map(past.map((task) => [task.id, stateOf(task)]));
  return (list: readonly Task[]) => {
    for (const all of Map.groupBy(list, ({ note }) => note.id).values()) {
      const news = all.filter((task) => told.get(task.id) !== stateOf(task));
      if (news.length === 0 || !all.every(isSettled)) continue;
      told = new Map([...told, ...news.map((task) => [task.id, stateOf(task)] as const)]);
      // Nobody needs to be told about a job they stopped themselves.
      const worthSaying = news.filter(({ status }) => status !== "stopped");
      if (worthSaying.length > 0) onSettled(all, worthSaying);
    }
  };
}
