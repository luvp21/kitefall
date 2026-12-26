import type { Details } from "./details.ts";
import type { KnowHowBook, Lesson } from "./know-how.ts";
import { type Fact, NOTHING_TOLD, type Told, findFacts, written } from "./memory.ts";
import type { Tasks } from "./tasks.ts";
import { type Heard, type Ways, findWays } from "./ways.ts";

type Options = { ways: Ways; knowHow: KnowHowBook; /** What it knows about the user. */ details: Pick<Details, "list" | "add">; /** The user can switch off that it remembers things about them. */ isRemembering: () => boolean; tasks: () => Pick<Tasks, "offer" | "takeOffer" | "noteLearned">; find?: typeof findWays; findAbout?: typeof findFacts };

/** Gets better at working for this user: from what they say about themselves and how they like things, and from jobs that went well. */
export function createLearning({ ways, knowHow, details, isRemembering, tasks, find = findWays, findAbout = findFacts }: Options) {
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

  /** Finds what one message says about the user. `question` is what Kitefall had asked them. */
  const hearFacts = (said: string, question?: string): Promise<Told> =>
    (isRemembering() ? findAbout(said, details.list(), question).catch((cause) => { shrug(cause); return NOTHING_TOLD; }) : Promise.resolve(NOTHING_TOLD));

  /** Keeps it at once. The user sees it, with their own words, and can take it back. */
  async function keepFacts(facts: readonly Fact[]): Promise<Fact[]> {
    try { for (const fact of facts) await details.add(fact); return [...facts]; } catch (cause) { shrug(cause as Error); return []; }
  }

  return {
    hear, keepStanding, offer, hearFacts, keepFacts,
    /** The user tells about themselves on purpose, so all of it holds from now on. */
    async introduce(said: string): Promise<{ facts: string[]; noted: string[] }> {
      const [{ facts }, heard] = await Promise.all([findAbout(said, details.list()), hear(said)]);
      return { facts: (await keepFacts(facts)).map(written), noted: await keepStanding(heard.map((way) => ({ ...way, isStanding: true }))) };
    },
    /** An answer to a question of a job, so no other job asks for it again. */
    hearAnswer: async (question: string, answer: string) => keepFacts((await hearFacts(answer, question)).facts),
    /** For something said straight to one job. */
    async hearAbout(taskId: string, title: string, said: string) {
      const [heard, { facts }] = await Promise.all([hear(said, [title]), hearFacts(said)]);
      await keepFacts(facts);
      await keepStanding(heard);
      offer(heard, taskId);
    },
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
