import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Work, checkWork, tellFixes } from "../../src/crew/checker.ts";
import { canCarryOn, handoffOf, leadingTo, tellProgress } from "../../src/crew/handoff.ts";
import { canSandbox, workPath } from "../../src/sandbox.ts";
import type { Task } from "../../src/tasks.ts";
import { makeLibrary, script } from "./script.ts";

// Asked before the first test is there. A wait between tests can let the cleanup run too early.
const canJail = await canSandbox(tmpdir());
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-check-")); await writeFile(join(folder, "bill.txt"), "total 40"); });
after(() => rm(folder, { recursive: true, force: true }));
const work: Work = { said: "add up the bill", task: "Add up the bill", plan: { steps: [], doneWhen: ["The total is right"] }, summary: "The total is 50", details: "", files: ["bill.txt"], opened: [], pages: null, done: ["Writing bill.txt"], helpers: [], refused: [], sent: [], known: [], earlier: [], ways: ["Write amounts with a comma"] };
const check = (think: ReturnType<typeof script>["think"], doing: string[] = []) => checkWork(work, { folder, workPlace: workPath(folder), shared: [], language: "English", library: makeLibrary(), onDoing: (now) => doing.push(now), onTokens: () => {}, think });
const wrong = { name: "verdict", args: { points: [{ what: "Total is right", is_met: false, proof: "The file says 40", fix: "Say 40 instead of 50" }, { what: "File is there", is_met: true, proof: "bill.txt", fix: "" }] } };

test("sees the request and the result, and says what is wrong", async () => {
  const model = script([wrong]);
  const found = await check(model.think);
  assert.deepEqual(found?.points.map(({ isMet }) => isMet), [false, true]);
  assert.match(tellFixes(found?.fixes ?? []), /Total is right: Say 40 instead of 50/);
  for (const part of [/add up the bill/, /The total is right/, /The total is 50/]) assert.match(model.asked[0].messages[1].content, part);
});

test("it can read the work but not change it", { skip: !canJail && "the sandbox is not allowed here" }, async () => {
  const place = workPath(folder);
  const model = script([{ name: "look", args: { purpose: "Reading the bill", command: `cat ${place}/bill.txt; echo changed > ${place}/bill.txt; echo new > ${place}/new.txt; echo ok > "\${TMPDIR:-/tmp}/copy" && echo tmp works` } }, wrong]);
  const doing: string[] = [];
  await check(model.think, doing);
  assert.match(model.last(), /total 40[\s\S]*tmp works/);
  assert.equal(await readFile(join(folder, "bill.txt"), "utf8"), "total 40");
  await assert.rejects(readFile(join(folder, "new.txt")));
  assert.deepEqual(doing, ["Reading the bill"]);
});

test("a checker that never comes to a verdict holds nobody up", async () => {
  assert.equal(await check(script([{ name: "verdict", args: { points: "fine" } }]).think), null);
});

const task = { title: "Find a laptop", status: "done", tab: null, note: { id: "1", text: "laptop dhundo", from: "laptop", isSpoken: false, language: "Hinglish" }, plan: null, list: null, steps: [{ kind: "search", text: "Searching", at: 1 }],
  result: { isDone: true, summary: "The HP is best", details: "", files: ["laptops.xlsx"], yourStep: null },
  helpers: [{ id: "1", name: "HP", goal: "", state: "done", doing: "", missing: "", startedAt: 1, endedAt: 2, facts: [{ text: "Costs 56,990", source: "https://a.example", isSeen: true }, { text: "Best ever", source: "https://b.example", isSeen: false }] }] } satisfies Partial<Task>;

test("a finished job passes on its files and confirmed facts, and nothing unconfirmed", () => {
  const baton = handoffOf(task as unknown as Task);
  assert.match(baton, /laptops\.xlsx[\s\S]*Costs 56,990 \[https:\/\/a\.example\]/);
  assert.doesNotMatch(baton, /Best ever/);
});

test("only work that touched nothing outside may start again by itself", () => {
  assert.equal(canCarryOn(task as unknown as Task), true);
  assert.equal(canCarryOn({ tab: null, steps: [], list: [] }), false, "its tabs are open already");
  assert.equal(canCarryOn({ tab: null, list: null, steps: [{ kind: "press", text: "Pressing Send", at: 1 }] }), false);
  assert.match(tellProgress(task as unknown as Task), /look at what is in the work folder first[\s\S]*Searching/);
  assert.equal(tellProgress({ steps: [], plan: null, helpers: null }), "");
});

test("a job that still waits for the user passes on how far it is, and that its next step isn't theirs to do", () => {
  const going = { ...task, status: "waiting", result: null, question: { kind: "approve", text: "Press “Proceed to checkout”" }, plan: { steps: [{ text: "Add the Dell to the cart", state: "done" }], doneWhen: ["The Dell is in the cart"] } };
  const baton = handoffOf(going as unknown as Task);
  assert.match(baton, /not finished[\s\S]*never do its next step[\s\S]*Add the Dell to the cart: done[\s\S]*waits for the user's answer to: Press “Proceed to checkout”/);
  assert.doesNotMatch(handoffOf(task as unknown as Task), /not finished/);
});

test("a follow-up to a follow-up knows about the first job too", () => {
  const all = [["a", []], ["b", ["a"]], ["other", []], ["c", ["b"]]].map(([id, after]) => ({ id, after }) as unknown as Task);
  assert.deepEqual(leadingTo({ after: ["c"] }, all).map(({ id }) => id), ["a", "b", "c"]);
  assert.deepEqual(leadingTo({ after: [] }, all), []);
});
