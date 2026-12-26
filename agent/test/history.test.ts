import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { openHistory } from "../src/history.ts";
import { type Task, createTasks } from "../src/tasks.ts";

const folders: string[] = [];
let folder = "";
beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-history-")); folders.push(folder); });
after(() => Promise.all(folders.map((path) => rm(path, { recursive: true, force: true }))));

const makeTask = (update: Partial<Task> = {}): Task => ({
  id: crypto.randomUUID(), title: "Fill the form", details: "x", note: { id: crypto.randomUUID(), text: "fill it", from: "laptop", isSpoken: false, language: "English" }, tab: null, status: "done", slot: null,
  steps: [{ kind: "web", text: "Opening example.com", at: 5 }], bench: null, plan: null, helpers: null, check: null, after: [], needsEnd: false, wasCutOff: false, offer: null, learned: null, tokens: 0, list: null, rows: null, putOffDays: 0, due: null, isRoutine: false, stepDoneAt: null, question: null, result: { isDone: true, summary: "ok", details: "", files: [], yourStep: null }, addedAt: 1, startedAt: 2, endedAt: 9, ...update,
});

test("brings finished tasks back after a restart, readable only by the user", async () => {
  const history = await openHistory(folder);
  const task = makeTask();
  history.save([task]);
  await history.flush();
  assert.deepEqual((await openHistory(folder)).past, [task]);
  assert.equal((await stat(join(folder, "tasks.json"))).mode & 0o777, 0o600);
});

test("work cut off by a restart comes back as stopped, never as waiting for a yes", async () => {
  const history = await openHistory(folder);
  history.save([makeTask({ status: "waiting", slot: 1, question: { kind: "approve", text: "Send?" }, result: null, endedAt: null })]);
  await history.flush();
  const { past } = await openHistory(folder);
  assert.deepEqual([past[0].status, past[0].question, past[0].slot, past[0].endedAt], ["stopped", null, null, 5]);
  let ran = 0;
  const tasks = createTasks(async () => { ran += 1; return { isDone: true, summary: "", details: "", files: [] }; }, () => {}, past);
  assert.equal(ran, 0, "nothing starts by itself");
  assert.equal(tasks.carryOn(past[0].id), true);
  assert.deepEqual([ran, tasks.list()[0].steps.length], [1, 1], "and it knows what it had done");
  assert.equal(tasks.carryOn(past[0].id), false);
});

test("closing keeps what was going on, even though it is stopped right after", async () => {
  const history = await openHistory(folder);
  const task = makeTask({ status: "working", result: null, endedAt: null });
  history.save([task]);
  await history.close();
  history.save([{ ...task, status: "stopped" }]);
  await history.flush();
  assert.equal((await openHistory(folder)).past[0].wasCutOff, true);
});

test("keeps an unreadable file aside instead of losing it", async (context) => {
  context.mock.method(console, "error", () => {});
  await writeFile(join(folder, "tasks.json"), "{half");
  assert.deepEqual((await openHistory(folder)).past, []);
  assert.ok((await readdir(folder)).some((name) => name.startsWith("tasks.json.unreadable-")));
});

test("keeps last pictures, and removes them with their task", async () => {
  const history = await openHistory(folder);
  const [kept, forgotten] = [makeTask(), makeTask()];
  for (const { id } of [kept, forgotten]) await history.savePicture(id, Buffer.from("jpg"));
  history.save([kept]);
  await history.flush();
  assert.equal(String(await history.picture(kept.id)), "jpg");
  assert.equal(await history.picture(forgotten.id), null);
  assert.equal(await history.picture("../tasks.json"), null);
});
