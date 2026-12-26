import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { CHANGED, type Work, createTasks } from "../src/tasks.ts";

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

test("a job that needs two others waits for both, and hears what it builds on", async () => {
  const finish = new Map<string, () => void>();
  const tasks = createTasks(({ title }) => new Promise((resolve) => { finish.set(title, () => resolve(done)); }), () => {});
  tasks.add([{ title: "A", details: "x", key: 1 }, { title: "B", details: "x", key: 2 }, { title: "C", details: "x", key: 3, needs: [1, 2] }]);
  const status = () => tasks.list().map((task) => task.status);
  assert.deepEqual(status(), ["working", "working", "queued"]);
  finish.get("A")?.(); await wait(5);
  assert.deepEqual(status(), ["done", "working", "queued"]);
  finish.get("B")?.(); await wait(5);
  assert.deepEqual(status(), ["done", "done", "working"]);
  assert.deepEqual(tasks.list()[2].after, tasks.list().slice(0, 2).map(({ id }) => id));
});

test("nothing is built on a job that was stopped", async () => {
  const tasks = createTasks(() => new Promise(() => {}), () => {});
  const [id] = tasks.add([{ title: "A", details: "x", key: 1 }, { title: "B", details: "x", key: 2, needs: [1] }]);
  tasks.stop(id);
  await wait(5);
  // The work itself never ends here, so the stop is only a request until it does.
  assert.equal(tasks.list()[1].status, "queued");
  const other = createTasks(async (_, _report, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))), () => {});
  const [first] = other.add([{ title: "A", details: "x", key: 1 }, { title: "B", details: "x", key: 2, needs: [1] }]);
  other.stop(first);
  await wait(5);
  assert.deepEqual(other.list().map(({ status }) => status), ["stopped", "stopped"]);
  assert.match(other.list()[1].result?.summary ?? "", /needed “A”/);
});

test("a change reaches a job that is going on exactly once, and not one that is over", async () => {
  const heard: (readonly string[])[] = [];
  let finish = () => {};
  const tasks = createTasks(async (_, report) => { await new Promise<void>((resolve) => { finish = resolve; }); heard.push(report.hear(), report.hear()); return done; }, () => {});
  const [id] = tasks.add(jobs(1));
  assert.equal(tasks.tell(id, "Under 500 please"), true);
  assert.equal(tasks.list()[0].steps.at(-1)?.kind, "you");
  finish(); await wait(5);
  assert.deepEqual(heard, [["Under 500 please"], []]);
  assert.equal(tasks.tell(id, "Too late"), false);
});

/** Asks once under every title that ends with a question mark, and otherwise goes on until it is stopped. */
const asking: Work = async ({ title }, report) => (title.endsWith("?") ? { ...done, summary: await report.ask({ kind: "approve", text: title }) } : new Promise(() => {}));

test("a change goes past the open question, which never counts as a yes", async () => {
  const heard: string[] = [];
  const tasks = createTasks(async (_, report) => { heard.push(await report.ask({ kind: "approve", text: "Go to the checkout" }), ...report.hear()); return done; }, () => {});
  const [id] = tasks.add(jobs(1));
  assert.equal(tasks.tell(id, "Take the cheaper one instead"), true);
  await wait(5);
  assert.deepEqual(heard, [CHANGED, "Take the cheaper one instead"]);
  assert.equal(tasks.list()[0].status, "done");
});

test("a follow-up starts while the job before it waits for a yes, unless it needs how that one ends", async () => {
  const tasks = createTasks(asking, () => {});
  const [first] = tasks.add([{ title: "Go to the checkout?", details: "x" }]);
  tasks.add([{ title: "Was it the best of the three", details: "x", after: [first] }, { title: "Save the receipt", details: "x", after: [first], needsEnd: true }]);
  assert.deepEqual(tasks.list().map(({ status }) => status), ["waiting", "working", "queued"]);
  tasks.answer(first, "yes");
  await wait(5);
  assert.deepEqual(tasks.list().map(({ status }) => status), ["done", "working", "working"]);
});

test("a follow-up sent while the job before it still works starts as soon as that one asks something", async () => {
  let ask = () => {};
  const tasks = createTasks(async ({ title }, report) => { if (title === "B") return done; await new Promise<void>((resolve) => { ask = resolve; }); return { ...done, summary: await report.ask({ kind: "approve", text: "Send it" }) }; }, () => {});
  const [first] = tasks.add([{ title: "A", details: "x" }]);
  tasks.add([{ title: "B", details: "x", after: [first] }]);
  assert.equal(tasks.list()[1].status, "queued");
  ask(); await wait(5);
  assert.deepEqual(tasks.list().map(({ status }) => status), ["waiting", "done"]);
});

test("a follow-up that only looks back is still done when the job before it was stopped", async () => {
  const tasks = createTasks(async ({ title }, _, signal) => (title === "B" ? done : new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)))), () => {});
  const [first] = tasks.add([{ title: "A", details: "x" }]);
  tasks.add([{ title: "B", details: "x", after: [first] }]);
  tasks.stop(first);
  await wait(5);
  assert.deepEqual(tasks.list().map(({ status }) => status), ["stopped", "done"]);
});

test("jobs that wait for the user keep no other job from starting", () => {
  const tasks = createTasks(asking, () => {});
  tasks.add(Array.from({ length: 5 }, (_, index) => ({ title: `Send ${index}?`, details: "x" })));
  tasks.add([{ title: "Find a train", details: "x" }]);
  assert.equal(tasks.list().at(-1)?.status, "working");
  assert.equal(new Set(tasks.list().map(({ slot }) => slot)).size, 6, "each one keeps a place of its own");
});
