import assert from "node:assert/strict";
import { test } from "node:test";
import { openSteps } from "../src/checkin.ts";
import { type Tandem, breakLine, createTandem, workedOn } from "../src/tandem.ts";
import { type Task, createTasks } from "../src/tasks.ts";

const MIN = 60_000;
const task = (update: Partial<Task>) => ({ id: "a", status: "working", startedAt: 5, endedAt: null, stepDoneAt: null, ...update }) as Task;
function setUp(list: Task[]) {
  const at = { now: 1000, list };
  const said: string[] = [];
  const tandem = createTandem({ tasks: () => at.list, say: (line) => { said.push(line); }, onChange: () => {}, onBreak: () => {}, now: () => at.now });
  return { at, said, tandem, now: () => tandem.get() as Tandem };
}

test("keeps questions for the break, and counts what was done", () => {
  const mine = task({ id: "me", status: "done", startedAt: null });
  const { at, said, tandem, now } = setUp([mine, task({ id: "a" }), task({ id: "b" })]);
  tandem.start(25, { taskId: "me", title: "Revise" });
  at.list = [mine, task({ id: "a", status: "waiting" }), task({ id: "b", status: "done", endedAt: 2000 })];
  at.now += 10 * MIN;
  tandem.look();
  assert.deepEqual([now().phase, tandem.isHolding()], ["focus", true]);
  at.now += 15 * MIN;
  tandem.look();
  assert.deepEqual([now().phase, tandem.isHolding(), said], ["break", false, ["Time for a break. Meanwhile I finished one job. One job just needs your yes."]]);
  at.now += 5 * MIN;
  tandem.look();
  assert.equal(now().phase, "over");
});

test("ends early once both sides are finished", () => {
  const { at, tandem, now } = setUp([task({ id: "me", status: "done", startedAt: null }), task({ id: "a" })]);
  tandem.start(25, { taskId: "me", title: "Call" });
  at.list = [task({ id: "me", status: "done", startedAt: null, stepDoneAt: 5000 }), task({ id: "a", status: "done", endedAt: 9000 })];
  at.now += MIN;
  tandem.look();
  assert.equal(now().phase, "break");
  tandem.look();
  assert.equal(now().phase, "over");
});

test("does not count the user's own job, or jobs from before", () => {
  const list = [task({ id: "me", status: "done", startedAt: null, endedAt: 2000 }), task({ id: "old", status: "done", endedAt: 10 }), task({ id: "new", status: "done", endedAt: 2000 })];
  assert.deepEqual(workedOn(list, 1000).map(({ id }) => id), ["new"]);
  assert.equal(breakLine(list, 1000, true, "Hinglish"), "तुम्हारा काम हो गया। इतने में मैंने एक काम निपटा दिया।");
});

test("does not call a job done while a step is left", () => {
  const list = [task({ status: "done", endedAt: 2000, result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: "Sign it", minutes: 2, lastDate: null } } })];
  assert.equal(breakLine(list, 1000, false, "Hinglish"), "चलो, अब break लो। एक काम में तुम्हारा एक छोटा सा step बचा है।");
});

test("a job left to the user stays on their list until it is ticked", () => {
  const tasks = createTasks(async () => { throw new Error("Kitefall must not start it"); }, () => {});
  const id = tasks.leave({ title: "Physics revise karna", details: "chapter 4", putOffDays: 14 });
  assert.deepEqual(openSteps(tasks.list()).map((item) => [item.id, item.putOffDays, item.startedAt]), [[id, 14, null]]);
  const soon = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("en-CA");
  const dated = tasks.leave({ title: "Submit DBMS", details: "dbms friday", due: soon });
  assert.equal(tasks.list().find((item) => item.id === dated)?.result?.yourStep?.lastDate, soon, "so it comes back in time");
  tasks.tickStep(dated, true);
  tasks.tickStep(id, true);
  assert.equal(openSteps(tasks.list()).length, 0);
});
