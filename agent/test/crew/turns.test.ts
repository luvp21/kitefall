import assert from "node:assert/strict";
import { test } from "node:test";
import { allDone, movedTo, readPlan, withPlanStep } from "../../src/crew/plan.ts";
import { createRepeatGuard } from "../../src/crew/repeats.ts";
import { type Turns, takeTurns } from "../../src/crew/turns.ts";
import { script } from "./script.ts";

const finish = { name: "finish", args: { summary: "ok" } };
const go = (think: Turns<string>["think"], more: Partial<Turns<string>> = {}) => takeTurns<string>({
  messages: [{ role: "user", content: "do it" }], tools: [], signal: new AbortController().signal, closing: "finish", maxSteps: 4, think,
  perform: async ({ name }) => `did ${name}`, close: async ({ args }) => ({ done: String(args.summary) }), ...more,
});

test("shows the result of each move to the next one, and ends when it is closed", async () => {
  const model = script([{ name: "look" }, finish]);
  assert.equal(await go(model.think), "ok");
  assert.equal(model.last(), "did look");
});

test("being sent back means more work, not the end", async () => {
  const model = script([finish, { name: "fix" }, finish]);
  let closes = 0;
  assert.equal(await go(model.think, { close: async () => (++closes === 1 ? { again: "The table is empty" } : { done: "fixed" }) }), "fixed");
  assert.equal(model.asked[1].messages.at(-1)?.content, "The table is empty");
});

test("what the user says in between comes before the next move", async () => {
  const model = script([{ name: "look" }, finish]);
  const said = [[], ["Only under 500"]];
  await go(model.think, { hear: () => said.shift() ?? [] });
  assert.match(model.last(), /Only under 500/);
});

test("out of steps, it has to close honestly instead of vanishing", async () => {
  let count = 0;
  const model = script([{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }, finish]);
  const wasLast: boolean[] = [];
  assert.equal(await go(model.think, { perform: async () => String(count++), close: async (_, isLast) => { wasLast.push(isLast); return { done: "half" }; } }), "half");
  assert.deepEqual([wasLast, model.asked.at(-1)?.only], [[true], "finish"]);
  assert.match(model.last(), /no time left/);
});

const many = (length: number) => script([...Array.from({ length }, (_, index) => ({ name: `m${index}` })), finish]);
test("gets as many more steps as it is given, again and again, and closes when it gets none", async () => {
  let count = 0;
  const given = [3, 2, 0], outs: boolean[] = [];
  const model = many(9);
  await go(model.think, { perform: async () => String(count++), mayGoOn: async (isOut) => { outs.push(isOut); return given.shift() ?? 0; } });
  assert.deepEqual([count, outs], [9, [true, true, true]]);
  assert.equal(model.asked.at(-1)?.only, "finish");
});

test("used up tokens are looked at like used up steps", async () => {
  let count = 0;
  const given = [5, 0];
  const model = many(4);
  await go(async (...asked) => ({ ...await model.think!(...asked), tokens: 100 }), { maxSteps: 40, maxTokens: 200, perform: async () => String(count++), mayGoOn: async () => given.shift() ?? 0 });
  assert.equal(count, 4);
});

test("an early look tells it to do the whole job or to wrap up, and ends nothing", async () => {
  const looks = async (more: number) => { const model = many(4); await go(model.think, { maxSteps: 10, firstLook: 2, perform: async () => "done", mayGoOn: async (isOut) => { assert.equal(isOut, false); return more; } }); return model.asked.map(({ messages }) => String(messages.at(-1)?.content)); };
  const well = await looks(20);
  assert.deepEqual(well.map((text) => /You have time/.test(text)), [false, false, false, true, false]);
  const badly = await looks(0);
  assert.deepEqual(badly.map((text) => /Wrap up soon/.test(text)), [false, false, false, true, true]);
});

test("the same move with the same result gets a nudge, and then an end", async () => {
  const model = script([{ name: "look" }, { name: "look" }, { name: "look" }, { name: "look" }, { name: "look" }, finish]);
  let looks = 0;
  await go(model.think, { maxSteps: 40, perform: async () => { looks += 1; return "nothing"; } });
  assert.equal(looks, 5);
  assert.match(model.asked[3].messages.at(-1)?.content ?? "", /exactly this before/);
});

test("two moves taking turns are a circle too, but new results are not", () => {
  const circle = createRepeatGuard();
  const seen = ["a", "b", "a", "b", "a"].map((name) => circle({ name, args: {} }, "same"));
  assert.deepEqual(seen, ["fine", "fine", "fine", "fine", "nudge"]);
  const scroll = createRepeatGuard();
  assert.ok(Array.from({ length: 9 }, (_, index) => scroll({ name: "scroll_down", args: {} }, `part ${index}`)).every((word) => word === "fine"));
});

test("a plan only moves forward, and every tool can say where it is", () => {
  const plan = readPlan({ steps: ["Find", "Write", "Check"], done_when: ["One page"] });
  assert.ok(plan);
  const later = movedTo(plan, 2);
  assert.deepEqual(later.steps.map(({ state }) => state), ["done", "doing", "todo"]);
  for (const wrong of [1, 2, 9, 1.5, "3", undefined]) assert.equal(movedTo(later, wrong), later);
  assert.ok(allDone(later).steps.every(({ state }) => state === "done"));
  assert.equal(readPlan({ steps: [] }), null);
  const [tool] = withPlanStep([{ type: "function", function: { name: "x", description: "", parameters: { type: "object", properties: { a: {} }, required: ["a"] } } }]);
  assert.deepEqual([Object.keys((tool.function.parameters as { properties: object }).properties), (tool.function.parameters as { required: string[] }).required], [["a", "plan_step"], ["a"]]);
});
