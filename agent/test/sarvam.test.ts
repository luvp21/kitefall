import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { nextMove, pauseAfter } from "../src/sarvam.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("a full minute is waited out, while other trouble ends sooner", () => {
  assert.deepEqual([1, 2, 3, 4].map((failed) => pauseAfter(failed, false, 0.5)), [2000, 4000, 8000, null]);
  const pauses = Array.from({ length: 10 }, (_, index) => pauseAfter(index + 1, true, 0.5));
  assert.equal(pauses.at(-1), null);
  assert.ok(pauses.reduce<number>((sum, pause) => sum + (pause ?? 0), 0) > 60_000);
  assert.notEqual(pauseAfter(3, true, 0), pauseAfter(3, true, 1), "jobs don't all come back at once");
});

test("a job goes on after Sarvam was too busy once, and a wrong request is not repeated", async () => {
  process.env.SARVAM_API_KEY ??= "test";
  let asked = 0;
  globalThis.fetch = async () => (++asked === 1 ? new Response("Rate limit exceeded", { status: 429 }) : Response.json({ choices: [{ message: { content: "Ready" } }] }));
  assert.equal((await nextMove("model", [], [])).text, "Ready");
  asked = 0;
  globalThis.fetch = async () => { asked++; return new Response("Bad request", { status: 400 }); };
  await assert.rejects(nextMove("model", [], []), /returned 400/);
  assert.equal(asked, 1);
});
