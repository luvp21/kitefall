import { setTimeout as wait } from "node:timers/promises";
import type { Mark } from "./circle.ts";
import type { Surface } from "./surface.ts";

const LOOKS_EVERY_MS = 500;
/** They have answered, so nothing waits longer than this for a page that has gone quiet. */
const LEAVES_WITHIN_MS = 2000;

/**
 * Keeps a field for the user's answer on the page the job is on, also if that page changes. The same question is on the board
 * and the phone, and whichever answer comes first counts. A page that can't show it is no problem.
 */
export function askHere(surface: Pick<Surface, "ask" | "circle" | "comeForward">, mark: Mark, everyMs = LOOKS_EVERY_MS): { said: Promise<string>; leave: () => Promise<void> } {
  const over = new AbortController();
  const { promise: said, resolve } = Promise.withResolvers<string>();
  let isShown = false;
  async function watch() {
    // A question that is answered at once, such as while they are focused, never gets here.
    await wait(everyMs, undefined, { signal: over.signal });
    await surface.comeForward?.().catch(() => { /* It is there when they look for it. */ });
    for (;;) {
      over.signal.throwIfAborted();
      isShown = true;
      const answer = await surface.ask?.(mark).catch(() => null);
      if (answer) { resolve(answer); return; }
      await wait(everyMs, undefined, { signal: over.signal });
    }
  }
  const watching = watch().catch(() => { /* They answered somewhere else, or the job was stopped. */ });
  return {
    said,
    /** Takes the field away, after the last look is over, or it would be drawn once more. */
    async leave() {
      over.abort();
      if (!isShown) return;
      await Promise.race([watching, wait(LEAVES_WITHIN_MS)]);
      await surface.circle(null).catch(() => { /* The page is gone, and the field with it. */ });
    },
  };
}
