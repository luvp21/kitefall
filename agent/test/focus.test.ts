import assert from "node:assert/strict";
import { test } from "node:test";
import { keepGoing } from "../src/focus.ts";
import type { Question, Reporter } from "../src/worker.ts";

function setUp(isHolding: boolean) {
  const asked: Question[] = [];
  const report: Reporter = { step: () => {}, show: () => {}, list: () => {}, crew: () => {}, used: () => {}, rows: () => {}, hear: () => [], ask: async (question) => { asked.push(question); return "yes"; } };
  return { asked, ask: keepGoing(report, () => isHolding).ask };
}

test("carries on past the first question while the user is focused, then waits", async () => {
  const { asked, ask } = setUp(true);
  assert.match(await ask({ kind: "question", text: "Branch?" }), /can't answer yet/);
  assert.equal(await ask({ kind: "question", text: "Branch and year?" }), "yes");
  assert.deepEqual(asked.map(({ text }) => text), ["Branch and year?"]);
});

test("never says yes for the user, and leaves files alone instead of asking", async () => {
  const { asked, ask } = setUp(true);
  assert.equal(await ask({ kind: "approve", text: "Delete a.png", canSkip: true }), "no");
  await ask({ kind: "approve", text: "Submit the form" });
  assert.deepEqual(asked.map(({ text }) => text), ["Submit the form"]);
});

test("asks straight away when nobody is focused", async () => {
  const { asked, ask } = setUp(false);
  await ask({ kind: "question", text: "Branch?" });
  await ask({ kind: "approve", text: "Delete a.png", canSkip: true });
  assert.equal(asked.length, 2);
});

test("what settles a question by itself is passed on", async () => {
  const report = { ask: async (_: Question, settled?: Promise<string>) => (await settled) ?? "never" } as unknown as Reporter;
  assert.equal(await keepGoing(report, () => false).ask({ kind: "takeover", text: "Pass the check" }, Promise.resolve("yes")), "yes");
});
