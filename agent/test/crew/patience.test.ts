import assert from "node:assert/strict";
import { test } from "node:test";
import { MORE_STEPS, createPatience } from "../../src/crew/patience.ts";
import { readPlan } from "../../src/crew/plan.ts";
import type { Verdict } from "../../src/decide.ts";

const USUAL = 45;
function patience(verdicts: readonly Verdict[], answer = true) {
  const told: string[] = [], shown: object[] = [];
  let left = [...verdicts], asked = 0;
  const watch = createPatience({
    decide: async (facts) => { shown.push(facts); const [first = "unsure", ...rest] = left; left = rest; return first; },
    askUser: async () => { asked += 1; return answer; }, tell: (what) => { told.push(what); }, usual: USUAL,
    about: () => ({ asked: "Put my list in the cart", plan: readPlan({ steps: ["Read the list", "Fill the cart"], done_when: [] }), workedMs: 600_000 }),
  });
  return { watch, told, shown, asked: () => asked };
}

test("shows what was done, what came of it and where the time went", () => {
  const { watch } = patience([]);
  watch.note({ what: "Opening shop.example (https://shop.example/pens)", where: "websites", ms: 240_000, outcome: "Pens" });
  watch.note({ what: "Pressing “Add to cart”", where: "websites", ms: 60_000, outcome: "1 in cart" });
  watch.note({ what: "Pressing “Add to cart”", where: "websites", ms: 1000, outcome: "1 in cart" });
  watch.note({ what: "Counting", where: "commands", ms: 30_000, outcome: "Exit code 1\nno such file" });
  assert.deepEqual(watch.facts(), {
    asked: "Put my list in the cart", plan: ["doing: Read the list", "open: Fill the cart"], time_passed: "10 min", steps_so_far: 4,
    time_went_into: "websites 5 min, thinking 4 min, commands 30 s", since_the_last_look: { new_steps: 2, repeated: 1, failed: 1 },
    last_steps: ["Opening shop.example (https://shop.example/pens)", "Pressing “Add to cart”", "Pressing “Add to cart” (again, with the same result)", "Counting (failed: no such file)"], times_it_got_more_time: 0,
  });
});

test("only what happened since the last look counts as new", async () => {
  const { watch, shown } = patience(["more", "more"]);
  watch.note({ what: "a", where: "websites", ms: 1, outcome: "1" });
  await watch.mayGoOn(false);
  watch.note({ what: "a", where: "websites", ms: 1, outcome: "1" });
  await watch.mayGoOn(true);
  assert.deepEqual(shown.map((facts) => (facts as { since_the_last_look: object }).since_the_last_look), [{ new_steps: 1, repeated: 0, failed: 0 }, { new_steps: 0, repeated: 1, failed: 0 }]);
});

test("a job that goes well gets more time without a question, but not for ever", async () => {
  const { watch, told, asked } = patience(Array.from({ length: 9 }, () => "more"));
  const given: number[] = [];
  for (let round = 0; round < 7; round += 1) given.push(await watch.mayGoOn(true));
  assert.deepEqual([given, asked(), told.length], [[...Array.from({ length: 6 }, () => MORE_STEPS), USUAL], 1, 6]);
});

test("a stuck one comes to an end, and in doubt the user decides", async () => {
  const stuck = patience(["stop"]);
  assert.deepEqual([await stuck.watch.mayGoOn(true), stuck.asked()], [0, 0]);
  assert.match(stuck.told[0], /nothing new/);
  const yes = patience(["unsure"]), no = patience(["unsure"], false);
  assert.deepEqual([await yes.watch.mayGoOn(true), await no.watch.mayGoOn(true), yes.asked(), no.asked()], [USUAL, 0, 1, 1]);
});

test("an early look never asks and never ends anything", async () => {
  const { watch, asked, told } = patience(["more", "stop", "unsure"]);
  assert.deepEqual([await watch.mayGoOn(false), await watch.mayGoOn(false), await watch.mayGoOn(false), asked(), told.length], [MORE_STEPS, 0, 0, 0, 0]);
});
