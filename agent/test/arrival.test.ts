import assert from "node:assert/strict";
import { test } from "node:test";
import { type Sent, createArrival, hungOf, sumUp } from "../src/arrival.ts";
import type { Job } from "../src/sky.ts";

const job = (id: string, more: Partial<Job> = {}): Job => ({ id, title: `Job ${id}`, status: "queued", putOffDays: 0, stepDoneAt: null, addedAt: 0, startedAt: null, endedAt: null, isRoutine: false, result: null, ...more });
const sent = (text: string, more: Partial<Sent> = {}): Sent => ({ text, sentAt: 1000, taskIds: [], isSorted: false, ...more });
const states = (messages: Sent[], jobs: Job[]) => hungOf({ at: 0, sent: messages }, jobs).map(({ title, state }) => [title, state]);

test("a message hangs there in the user's own words until its jobs are found", () => {
  assert.deepEqual(states([sent("papa ka bill"), sent("")], []), [["papa ka bill", "new"], ["A voice note or a file", "new"]]);
  assert.deepEqual(states([sent("papa ka bill", { taskIds: ["a", "b"], isSorted: true })], [job("a"), job("b", { status: "working" })]), [["Job a", "next"], ["Job b", "working"]]);
});

test("a message keeps its place when it turns into its first job", () => {
  const keys = (messages: Sent[]) => hungOf({ at: 0, sent: messages }, [job("a"), job("b")]).map(({ key }) => key);
  assert.deepEqual(keys([sent("one"), sent("two")]), ["0", "1"]);
  assert.deepEqual(keys([sent("one", { taskIds: ["a", "b"], isSorted: true }), sent("two")]), ["0", "0.1", "1"]);
});

test("a reminder or a rule leaves nothing hanging, and a job that was removed is gone", () => {
  assert.deepEqual(states([sent("call mumma at 8", { isSorted: true }), sent("x", { taskIds: ["gone"], isSorted: true })], []), []);
});

test("only work that is really over is cut", () => {
  const yourStep = { text: "Pay it", minutes: 2 };
  assert.deepEqual(states([sent("all", { taskIds: ["a", "b", "c", "d", "e"], isSorted: true })], [
    job("a", { status: "done", endedAt: 5 }), job("b", { status: "done", endedAt: 5, result: { yourStep } }), job("c", { status: "waiting" }), job("d", { status: "failed", endedAt: 5 }), job("e", { status: "done", endedAt: 5, stepDoneAt: 6, result: { yourStep } }),
  ]).map(([, state]) => state), ["cut", "yours", "asks", "failed", "cut"]);
});

test("the last line never calls something done that isn't", () => {
  const over = (states: ("cut" | "yours" | "failed" | "working")[]) => sumUp(states.map((state) => ({ state })));
  assert.equal(over(["cut", "working"]), null, "still going");
  assert.equal(over([]), null);
  assert.deepEqual(over(["cut", "cut"]), { title: "Nothing left hanging", rest: "" });
  assert.deepEqual(over(["cut"]), { title: "Nothing left hanging", rest: "" });
  assert.deepEqual(over(["cut", "yours", "cut"]), { title: "2 of 3 cut loose", rest: "1 needs a small step from you." });
  assert.deepEqual(over(["yours", "yours"]), { title: "Ready for you", rest: "2 need a small step from you." });
  assert.deepEqual(over(["cut", "yours", "failed"]), { title: "1 of 3 cut loose", rest: "1 needs a small step from you, 1 didn’t finish." });
  assert.deepEqual(over(["failed"]), { title: "That didn’t work", rest: "1 didn’t finish." });
});

test("it is told about once per message, and goes when it is put away", () => {
  const told: (number | null)[] = [];
  const arrival = createArrival((now) => told.push(now && now.sent.filter(({ isSorted }) => isSorted).length), () => false, () => 7);
  const sorted = arrival.open([{ text: "one", sentAt: 1 }, { text: "two", sentAt: 2 }]);
  sorted(0, "one", ["a"]);
  sorted(1, "two, as it was said", []);
  assert.deepEqual(arrival.get(), { at: 7, sent: [{ text: "one", sentAt: 1, taskIds: ["a"], isSorted: true }, { text: "two, as it was said", sentAt: 2, taskIds: [], isSorted: true }] });
  arrival.putAway();
  sorted(0, "late", ["z"]);
  assert.equal(arrival.get(), null);
  assert.deepEqual(told, [0, 1, 2, null]);
});

test("what comes while the last pile is still going on joins it, and otherwise starts a new one", () => {
  let isGoing = true;
  let clock = 0;
  const arrival = createArrival(() => {}, () => isGoing, () => (clock += 1));
  arrival.open([{ text: "one", sentAt: 1 }])(0, "one", ["a"]);
  const later = arrival.open([{ text: "two", sentAt: 2 }]);
  later(0, "two", ["b"]);
  assert.deepEqual(arrival.get()?.sent.map(({ text, taskIds }) => [text, ...taskIds]), [["one", "a"], ["two", "b"]]);
  isGoing = false;
  arrival.open([{ text: "three", sentAt: 3 }]);
  later(0, "two again", ["c"]);
  assert.deepEqual(arrival.get()?.sent.map(({ text }) => text), ["three"]);
});
