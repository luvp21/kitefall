import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { type Work, createTasks } from "../src/tasks.ts";

const done = { isDone: true, summary: "ok", details: "", files: [] };
const jobs = (count: number) => Array.from({ length: count }, (_, index) => ({ title: `Task ${index}`, details: "x" }));

test("runs four at once, each with its own window, and queues the rest", async () => {
  const finish: (() => void)[] = [];
  const tasks = createTasks(() => new Promise((resolve) => { finish.push(() => resolve(done)); }), () => {});
  tasks.add(jobs(6));
  assert.deepEqual(tasks.list().map(({ slot }) => slot), [0, 1, 2, 3, null, null]);
  finish[1]();
  await wait(5);
  assert.equal(tasks.list()[1].status, "done");
  assert.deepEqual([tasks.list()[4].status, tasks.list()[4].slot], ["working", 1]);
});

test("waits for the answer and carries on with it", async () => {
  const work: Work = async (_, report) => ({ ...done, summary: await report.ask({ kind: "approve", text: "Send?" }) });
  const tasks = createTasks(work, () => {});
  const [id] = tasks.add(jobs(1));
  assert.equal(tasks.list()[0].status, "waiting");
  assert.equal(tasks.answer("someone-else", "yes"), false);
  assert.equal(tasks.answer(id, "yes"), true);
  await wait(5);
  assert.equal(tasks.list()[0].result?.summary, "yes");
  assert.equal(tasks.answer(id, "yes"), false, "an old answer can't approve anything later");
});

test("stopping a waiting task never counts as a yes", async () => {
  let wentOn = false;
  const tasks = createTasks(async (_, report) => { await report.ask({ kind: "approve", text: "Pay?" }); wentOn = true; return done; }, () => {});
  const [id] = tasks.add(jobs(1));
  tasks.stop(id);
  await wait(5);
  assert.equal(tasks.list()[0].status, "stopped");
  assert.equal(wentOn, false);
});

test("one failing task doesn't stop the others", async (context) => {
  context.mock.method(console, "error", () => {});
  const tasks = createTasks(async ({ title }) => { if (title === "Task 0") throw new Error("boom"); return done; }, () => {});
  tasks.add(jobs(2));
  await wait(5);
  assert.deepEqual(tasks.list().map(({ status }) => status), ["failed", "done"]);
});

test("remembers the message behind each task, and can do a finished one again", async () => {
  const tasks = createTasks(async () => done, () => {});
  const [id] = tasks.add(jobs(2), { said: "do both" });
  const [first, second] = tasks.list();
  assert.equal(first.note.text, "do both");
  assert.equal(first.note.id, second.note.id);
  assert.equal(tasks.again(id), false, "it is still going");
  await wait(5);
  assert.equal(tasks.again(id), true);
  assert.equal(tasks.list().length, 3);
  assert.notEqual(tasks.list()[2].note.id, first.note.id);
});

test("forgets only finished tasks", async () => {
  const tasks = createTasks(({ title }) => (title === "Task 0" ? Promise.resolve(done) : new Promise(() => {})), () => {});
  const ids = tasks.add(jobs(2));
  await wait(5);
  tasks.forget(ids);
  assert.deepEqual(tasks.list().map(({ title }) => title), ["Task 1"]);
});
