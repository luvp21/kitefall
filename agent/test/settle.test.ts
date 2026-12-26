import assert from "node:assert/strict";
import { test } from "node:test";
import { createTellings, hasMovedOn } from "../src/settle.ts";
import type { Task } from "../src/tasks.ts";

const job = (id: string, asks: string | null) => ({ id, question: asks ? { kind: "approve", text: asks } : null }) as unknown as Task;

test("a yes that was given is not asked for out loud", () => {
  const news = [job("a", null), job("b", "Submit the form")];
  assert.equal(hasMovedOn(news, news), false);
  assert.equal(hasMovedOn(news, [job("a", null), job("b", null)]), true);
  assert.equal(hasMovedOn(news, [job("a", null), job("b", "Type the other 16 rows")]), true);
  assert.equal(hasMovedOn([job("a", null)], [job("a", null), job("b", null)]), false);
});

test("results that come in together are told one by one, and all but the first say which job they are about", async () => {
  let clock = 0;
  const tell = createTellings(100, () => clock);
  const told: string[] = [];
  const say = (what: string, isTold = true) => tell(async (isAlone) => { await new Promise((done) => setTimeout(done, 5)); told.push(`${what} ${isAlone ? "alone" : "among others"}`); return isTold; });
  await Promise.all([say("muted", false), say("one"), say("two")]);
  await assert.rejects(tell(async () => { throw new Error("no voice"); }), /no voice/);
  clock = 500;
  await say("later");
  assert.deepEqual(told, ["muted alone", "one alone", "two among others", "later alone"]);
});
