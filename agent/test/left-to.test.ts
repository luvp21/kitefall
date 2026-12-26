import assert from "node:assert/strict";
import { test } from "node:test";
import { LEFT_KINDS, isReady, readKind, readyWords, stepLine } from "../src/left-to.ts";
import { orderPage } from "../src/phone-app/job-pages.ts";
import type { Task } from "../src/tasks.ts";

const job = (title: string, more: Partial<Task> = {}) => ({ id: title, title, status: "done", stepDoneAt: null, steps: [], question: null, result: { isDone: true, summary: "It is on one page", details: "", files: [], yourStep: null }, ...more }) as unknown as Task;
const letter = (more: Partial<Task> = {}) => job("Leave letter", { result: { isDone: true, summary: "It is on one page", details: "", files: [], yourStep: { text: "Email it to the office", minutes: 1, lastDate: null, kind: "send" } }, ...more });

test("a letter nobody sent is ready, and done only once the step is ticked", () => {
  assert.deepEqual([isReady(letter()), readyWords(letter()).long], [true, "Written, not sent yet"]);
  assert.equal(isReady(letter({ stepDoneAt: 5 })), false);
  assert.equal(isReady(letter({ status: "failed" })), false);
  assert.equal(isReady(job("Notes")), false);
});

test("the message on the phone says what is still open instead of all finished", () => {
  assert.match(orderPage([letter()]).text, /^\*Written, not sent yet\*\n\n👉 \*Leave letter\*/);
  assert.match(orderPage([letter(), job("Notes")]).text, /^\*My part is over\. 1 still needs you\*[^]*✅ \*Notes\*/);
  assert.match(orderPage([letter({ stepDoneAt: 5 })]).text, /^\*All finished\*/);
});

test("jobs from before the label, and words the model made up, fall back to a plain one", () => {
  assert.equal(readKind("teleport"), null);
  assert.equal(readKind("nothing"), null);
  assert.equal(readyWords(job("Old", { result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: "x", minutes: 1, lastDate: null } } })).long, "Your turn");
  assert.ok(LEFT_KINDS.every((kind) => readyWords(letter({ result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: "x", minutes: 1, lastDate: null, kind } } })).short.length <= 16), "short enough for the table");
});

test("minutes nobody guessed are not made up", () => {
  assert.equal(stepLine({ text: "Send it", minutes: 2 }), "Send it (2 min)");
  assert.equal(stepLine({ text: "gym", minutes: 0 }), "gym");
  assert.equal(stepLine({ text: "abcdef", minutes: 0 }, 4), "abc…");
  assert.equal(stepLine(null), "");
});
