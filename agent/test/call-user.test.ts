import assert from "node:assert/strict";
import { test } from "node:test";
import { callFor, createCaller } from "../src/call-user.ts";
import type { Task } from "../src/tasks.ts";
import type { Question } from "../src/worker.ts";

const waiting = (question: Question | null) => ({ id: "a", title: "Laptop", note: { language: "English" }, question }) as Task;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

function setUp(isQuiet = () => false) {
  const shown: string[] = [];
  const answered: string[] = [];
  let gone = 0;
  const call = createCaller({
    unseenMs: 20, isQuiet, answer: (id, answer) => { answered.push(`${id} ${answer}`); return true; },
    popUp: (_, body, choices, signal) => { shown.push(body); signal.addEventListener("abort", () => { gone += 1; }); return Promise.resolve(body.includes("Open this page") ? choices[0].name : null); },
  });
  return { call, shown, answered, gone: () => gone };
}

test("a question nobody answered for a while comes up over everything, and can be answered there", async () => {
  const { call, shown, answered } = setUp();
  const list = [waiting({ kind: "approve", text: "Open this page in your browser", detail: "https://shop.example/1" })];
  call(list);
  assert.deepEqual(shown, [], "the board and the phone come first");
  await pause(50);
  call(list);
  await pause(50);
  assert.deepEqual([shown, answered], [["Laptop: Open this page in your browser\nhttps://shop.example/1"], ["a yes"]]);
});

test("a question that was answered in time never comes up", async () => {
  const { call, shown, gone } = setUp();
  call([waiting({ kind: "question", text: "Which size?" })]);
  call([waiting(null)]);
  await pause(50);
  assert.deepEqual([shown, gone()], [[], 0]);
});

test("a sign-in can't wait, and nobody is disturbed while they concentrate", async () => {
  let isQuiet = true;
  const { call, shown } = setUp(() => isQuiet);
  const [question, signIn] = [waiting({ kind: "question", text: "Which size?" }), { ...waiting({ kind: "takeover", text: "Sign in" }), id: "b" }];
  call([question, signIn]);
  await pause(50);
  assert.deepEqual(shown, ["Laptop: Sign in"]);
  isQuiet = false;
  await pause(50);
  assert.equal(shown.length, 2);
});

test("a yes is only offered for something that can be seen in full", () => {
  const names = (question: Question) => callFor(waiting(question) as Task & { question: Question }).choices.map(({ name }) => name);
  assert.deepEqual(names({ kind: "approve", text: "Submit the form", detail: "Name: Ravi" }), ["yes", "no"]);
  assert.deepEqual(names({ kind: "approve", text: "Submit the form", detail: "x".repeat(400) }), ["seen"]);
  assert.deepEqual(names({ kind: "question", text: "Which size?" }), ["seen"]);
});
