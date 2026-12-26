import assert from "node:assert/strict";
import { after, test } from "node:test";
import { TALK_MODEL, nextMove } from "../src/sarvam.ts";

// Alone in this file, as which model is resting is shared by everything that runs together.
process.env.SARVAM_API_KEY ??= "test";
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });

test("a model that says nothing is left for its backup, even if the request never ends", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "warn", () => {});
  const asked: string[] = [];
  globalThis.fetch = (_url, options) => {
    const { model } = JSON.parse(String(options?.body));
    asked.push(model);
    return asked.length === 1 ? new Promise(() => {}) : Promise.resolve(Response.json({ choices: [{ message: { content: "Here" } }] }));
  };
  const answer = nextMove(TALK_MODEL, [], []);
  t.mock.timers.tick(31_000);
  assert.equal((await answer).text, "Here");
  assert.equal(new Set(asked).size, 2);
});
