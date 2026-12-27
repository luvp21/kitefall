import { setTimeout as wait } from "node:timers/promises";
import type { Mark } from "./circle.ts";
import type { RobotCheck, Surface } from "./surface.ts";

const LOOKS_EVERY_MS = 700;
/** Long enough for somebody to finish typing the letters. */
const STEADY_LOOKS = 5;
/** The user has answered, so nothing waits longer than this for a page that has gone quiet. */
const LEAVES_WITHIN_MS = 2000;

/** What the agent is told about a CAPTCHA. It never gets to solve one. */
export function tellCheck(check: RobotCheck | null): string {
  if (!check) return "";
  if (check === "page") return "\nThis page only checks that a person is here. Call hand_over now, and ask the user to pass the check. Don't open the page again.";
  return `\nThere is a CAPTCHA here that only the user can do${check === "letters" ? " (letters to type from a picture)" : ""}. Fill in everything else first. Then call hand_over for the CAPTCHA, and only after that press the final button.`;
}

/**
 * Keeps the circle at the place where the user is needed, on every page they get to. `passed` turns into a yes once they press
 * the button next to it, or as soon as a check is passed or they are signed in, and nothing else is left there. So nobody has to
 * come back and say so.
 */
export function stayWith(surface: Pick<Surface, "robotCheck" | "circle">, mark: Mark, everyMs = LOOKS_EVERY_MS, isSignIn = false) {
  const over = new AbortController();
  const { promise: passed, resolve } = Promise.withResolvers<string>();
  async function watch() {
    let wasOpen = false;
    for (let clear = 0; clear < STEADY_LOOKS;) {
      await wait(everyMs, undefined, { signal: over.signal });
      // Between two pages nothing can be read for a moment. That is no answer.
      const check = await surface.robotCheck().catch(() => undefined);
      over.signal.throwIfAborted();
      // An older extension can't draw it. The question itself is still on the board and the phone.
      const circled = await surface.circle(mark).catch(() => "clear");
      if (circled === "done") break;
      wasOpen ||= Boolean(check) || (isSignIn && circled === "open");
      clear = wasOpen && check === null && circled === "clear" ? clear + 1 : 0;
    }
    resolve("yes");
  }
  const watching = watch().catch(() => { /* They answered somewhere else, or the job was stopped. */ });
  return {
    passed,
    /** Takes the circle away, after the last look is over, or it would be drawn once more. */
    async leave() {
      over.abort();
      await Promise.race([watching, wait(LEAVES_WITHIN_MS)]);
      await surface.circle(null).catch(() => { /* The page is gone, and the circle with it. */ });
    },
  };
}
