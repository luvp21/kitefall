import type { Move } from "../sarvam.ts";

const REMEMBERED = 12;
const NUDGE_AT = 3;
const STOP_AT = 5;
export const NUDGE = "You have done exactly this before, and the result was the same. It won't change. Do something else, or finish with what you have and say what is missing.";

/**
 * Notices an agent going round in circles. A move counts as a repeat only if it also gave the same result, so scrolling
 * and running tests again are fine. Looking back over several moves also catches two moves that take turns.
 */
export function createRepeatGuard() {
  let recent: readonly string[] = [];
  return ({ name, args }: Pick<Move, "name" | "args">, outcome: string): "fine" | "nudge" | "stop" => {
    const key = JSON.stringify([name, args, outcome]);
    recent = [...recent, key].slice(-REMEMBERED);
    const times = recent.filter((item) => item === key).length;
    if (times >= STOP_AT) return "stop";
    return times >= NUDGE_AT ? "nudge" : "fine";
  };
}
