import type { Reporter } from "./worker.ts";

const CARRY_ON = `(They are focused on their own work and can't answer yet. Do everything you can without this: finish every other part, and use what you know. Then ask once more for all that is still missing, in one short question, right before the last step.)`;

/** While the user is focused, a job doesn't stop at its first question. It does all the rest, and asks once at the end. */
export function keepGoing(report: Reporter, isHolding: () => boolean): Reporter {
  let hasCarriedOn = false;
  return {
    ...report,
    ask: async (question, settled) => {
      if (isHolding() && question.canSkip) return "no";
      if (isHolding() && question.kind === "question" && !hasCarriedOn) {
        hasCarriedOn = true;
        return CARRY_ON;
      }
      return report.ask(question, settled);
    },
  };
}
