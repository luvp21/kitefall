import type { RobotCheck, Surface } from "./surface.ts";

const LOOKS_EVERY_MS = 1200;
/** Long enough for somebody to finish typing the letters. */
const STEADY_LOOKS = 3;

/** What the agent is told about a CAPTCHA. It never gets to solve one. */
export function tellCheck(check: RobotCheck | null): string {
  if (!check) return "";
  if (check === "page") return "\nThis page only checks that a person is here. Call hand_over now, and ask the user to pass the check. Don't open the page again.";
  return `\nThere is a CAPTCHA here that only the user can do${check === "letters" ? " (letters to type from a picture)" : ""}. Fill in everything else first. Then call hand_over for the CAPTCHA, and only after that press the final button.`;
}

/** Resolves with a yes as soon as the check is passed, so nobody has to come back and say so. Never resolves if there was none. */
export function whenPassed(surface: Pick<Surface, "robotCheck">, signal: AbortSignal, everyMs = LOOKS_EVERY_MS): Promise<string> {
  return new Promise((done) => {
    let wasOpen = false;
    let clear = 0;
    const timer = setInterval(async () => {
      if (signal.aborted) { clearInterval(timer); return; }
      // Between two pages nothing can be read for a moment. That is no answer.
      const check = await surface.robotCheck().catch(() => undefined);
      if (check) { wasOpen = true; clear = 0; }
      else if (check === null && wasOpen && (clear += 1) >= STEADY_LOOKS) { clearInterval(timer); done("yes"); }
    }, everyMs);
    signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  });
}
