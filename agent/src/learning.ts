import type { KnowHowBook, Lesson } from "./know-how.ts";
import type { Tasks } from "./tasks.ts";
import { type Heard, type Ways, findWays } from "./ways.ts";

type Options = { ways: Ways; knowHow: KnowHowBook; tasks: () => Pick<Tasks, "offer" | "takeOffer" | "noteLearned">; find?: typeof findWays };

/** Gets better at working for this user: from what they say about how they like things, and from jobs that went well. */
export function createLearning({ ways, knowHow, tasks, find = findWays }: Options) {
  // Learning is an extra. If it fails, the job itself must go on as if nothing happened.
  const shrug = (cause: Error) => console.warn("Nothing was learned:", cause.message);

  /** Finds how they like things in one message. */
  const hear = (said: string, jobs: readonly string[] = []): Promise<Heard[]> => find(said, ways.list(), jobs).catch((cause) => { shrug(cause); return []; });

  /** Keeps what they said holds from now on, and gives it back in words. */
  async function keepStanding(heard: readonly Heard[]): Promise<string[]> {
    const standing = heard.filter(({ isStanding }) => isStanding);
    try {
      for (const way of standing) await ways.add(way);
      return standing.map(({ text }) => text);
    } catch (cause) { shrug(cause as Error); return []; }
  }

  /** A correction of one job may be a habit, but only the user knows. They are asked under that job. */
  function offer(heard: readonly Heard[], taskId: string | undefined) {
    const once = heard.find(({ isStanding }) => !isStanding);
    if (once && taskId) tasks().offer(taskId, once);
  }

  return {
    hear, keepStanding, offer,
    /** For something said straight to one job. */
    async hearAbout(taskId: string, title: string, said: string) { const heard = await hear(said, [title]); await keepStanding(heard); offer(heard, taskId); },
    /** The user's answer to an offer. */
    async settle(taskId: string, isKept: boolean): Promise<boolean> {
      const offered = tasks().takeOffer(taskId);
      if (offered && isKept) await ways.add(offered);
      return offered !== null;
    },
    /** Goes on after the job is over, so nobody waits for it. */
    learn(taskId: string, lesson: Lesson) { knowHow.learn(lesson).then((name) => { if (name) tasks().noteLearned(taskId, name); }).catch(shrug); },
  };
}
