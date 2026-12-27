import type { Verdict } from "../decide.ts";
import type { Plan } from "./plan.ts";

/** How many more steps a job gets when it is still getting somewhere. After these it is looked at again. */
export const MORE_STEPS = 20;
/** A job that goes well gets more time this often before the user is asked. */
const MOST_ALONE = 6;
const LAST_STEPS = 10;
const MAX_ASKED = 600;
const MAX_WHAT = 90;
/** What a step begins its answer with when it came to nothing. */
const CAME_TO_NOTHING = /^(That failed|Stopped: it took|Exit code [1-9]|There is no such|Not (run|read|opened|pressed|saved))/;

/** One step: what it was, how long it took and what came of it. `where` is what it had to wait for. */
export type Made = { what: string; where: "websites" | "commands"; ms: number; outcome: string };
type Went = "new" | "again" | "failed";
type Kept = { what: string; went: Went; why: string };
const MAX_WHY = 90;
/** What came of a step, for whoever has to judge it. */
const cameOf = ({ went, why }: Kept) => (went === "new" ? "" : went === "again" ? " (again, with the same result)" : ` (failed: ${why})`);
const STATES = { done: "done", doing: "doing", todo: "open" } as const;

/** The first line says what went wrong. After a command it is the last one. */
const whyOf = (outcome: string) => ((/^(Exit code|Stopped)/.test(outcome) ? outcome.trim().split("\n").at(-1) : outcome.replace(/^That failed: /, "").split("\n", 1)[0]) ?? "").slice(0, MAX_WHY);
const inWords = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

type Options = {
  decide: (facts: object) => Promise<Verdict>;
  /** The user's own yes, for when it can't be told. */
  askUser: () => Promise<boolean>;
  tell: (what: string) => void;
  /** What the job is and how far its plan has come, as it is now. `workedMs` leaves out the time it waited for the user. */
  about: () => { asked: string; plan: Plan | null; workedMs: number };
  /** The steps a job gets at first, and again after a yes from the user. */
  usual: number;
};

/** Watches how a job goes, and decides whether it gets more time once it has used up what a job usually gets. */
export function createPatience({ decide, askUser, tell, about, usual }: Options) {
  let steps: readonly Kept[] = [];
  let lookedAt = 0;
  let given = 0;
  let spent = { websites: 0, commands: 0 };
  const known = new Set<string>();

  function facts() {
    const { asked, plan, workedMs } = about();
    const lately = steps.slice(lookedAt);
    const count = (went: Went) => lately.filter((step) => step.went === went).length;
    const thinking = Math.max(0, workedMs - spent.websites - spent.commands);
    return {
      asked: asked.slice(0, MAX_ASKED),
      plan: plan?.steps.map(({ text, state }) => `${STATES[state]}: ${text}`) ?? [],
      time_passed: inWords(workedMs), steps_so_far: steps.length,
      time_went_into: Object.entries({ ...spent, thinking }).filter(([, ms]) => ms > 0).sort(([, a], [, b]) => b - a).map(([where, ms]) => `${where} ${inWords(ms)}`).join(", "),
      since_the_last_look: { new_steps: count("new"), repeated: count("again"), failed: count("failed") },
      last_steps: steps.slice(-LAST_STEPS).map((step) => `${step.what}${cameOf(step)}`),
      times_it_got_more_time: given,
    };
  }

  return {
    note({ what, where, ms, outcome }: Made) {
      const key = JSON.stringify([what, outcome]);
      const went: Went = CAME_TO_NOTHING.test(outcome) ? "failed" : known.has(key) ? "again" : "new";
      known.add(key);
      steps = [...steps, { what: what.slice(0, MAX_WHAT), went, why: whyOf(outcome) }];
      spent = { ...spent, [where]: spent[where] + ms };
    },
    facts,
    /** How many more steps it gets. While it still has some, 0 only means that it should come to an end soon. */
    async mayGoOn(isOut: boolean): Promise<number> {
      const verdict = await decide(facts());
      lookedAt = steps.length;
      if (!isOut) return verdict === "more" ? MORE_STEPS : 0;
      if (verdict === "more" && given < MOST_ALONE) {
        given += 1;
        tell("Taking more time, as it is still getting somewhere");
        return MORE_STEPS;
      }
      if (verdict === "stop") { tell("Coming to an end, as the last steps brought nothing new"); return 0; }
      return await askUser() ? usual : 0;
    },
  };
}
