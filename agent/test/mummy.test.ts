import assert from "node:assert/strict";
import { test } from "node:test";
import { readCall } from "../src/mummy-words.ts";
import { type Caught, createMummy } from "../src/mummy.ts";
import { atVolume, isAnswerOver, loudness, toWav } from "../src/room.ts";

const S = 1000;
type Verdict = "excuse" | "back" | "break" | "done" | "hand_over";
function sit(answers: [string, Verdict][] = []) {
  const at = { now: 1_000_000, idle: 0 };
  const caught: Caught[] = [], jobs: string[] = [], done: string[] = [], said: string[] = [];
  const mummy = createMummy({
    waits: { idleMs: 180 * S, siteMs: 15 * S, againMs: 45 * S }, now: () => at.now, idleMs: async () => at.idle,
    say: async (line) => { said.push(line); }, scold: async (given) => { caught.push(given); return "क्या कर रहे हो?"; },
    hear: async () => answers[0]?.[0] ?? "", judge: async () => ({ verdict: answers.shift()![1], minutes: 5, job: "resume banao", line: "अच्छा" }),
    handOver: async (job) => { jobs.push(job); }, onDone: (id) => { done.push(id); }, onChange: () => {},
  });
  void mummy.start({ goal: "Resume bhejna", taskId: "t1", minutes: 60 });
  const pass = async (ms: number, idle = 0) => { at.now += ms; at.idle = idle; await mummy.look(); };
  return { mummy, pass, caught, jobs, done, said };
}

test("leaves someone who is working alone, and calls out an idle laptop", async () => {
  const { pass, caught } = sit();
  await pass(100 * S, 2 * S);
  assert.equal(caught.length, 0);
  await pass(100 * S, 185 * S);
  assert.deepEqual([caught[0].level, caught[0].idleMinutes, caught[0].site], [1, 3, null]);
});

test("notices a video only after it stays open, and gets louder", async () => {
  const { mummy, pass, caught } = sit([["nahi", "excuse"], ["bas do minute", "excuse"]]);
  await pass(60 * S);
  mummy.see({ site: "youtube.com", title: "Stand up" });
  await pass(5 * S);
  assert.equal(caught.length, 0);
  await pass(11 * S);
  await pass(10 * S);
  assert.equal(caught.length, 1);
  await pass(40 * S);
  assert.deepEqual(caught.map(({ level }) => level), [1, 2]);
  mummy.see(null);
  await pass(60 * S);
  assert.equal(caught.length, 2);
});

test("a real reason gets a break", async () => {
  const { mummy, pass, caught } = sit([["khana kha raha hoon", "break"]]);
  await pass(200 * S, 200 * S);
  assert.equal(mummy.get()?.mood, "resting");
  await pass(200 * S, 400 * S);
  assert.equal(caught.length, 1);
  await pass(101 * S, 500 * S);
  await pass(50 * S, 550 * S);
  assert.equal(caught.length, 2);
});

test("hands the job over, or ticks the step, and then leaves", async () => {
  const stuck = sit([["tum kar do", "hand_over"]]);
  await stuck.pass(200 * S, 200 * S);
  assert.deepEqual([stuck.jobs, stuck.mummy.get()], [["resume banao"], null]);
  const finished = sit([["ho gaya", "done"]]);
  await finished.pass(200 * S, 200 * S);
  assert.deepEqual([finished.done, finished.mummy.get()], [["t1"], null]);
});

test("stops calling an empty room, and starts again when someone is back", async () => {
  const { pass, caught } = sit();
  for (let turn = 0; turn < 6; turn += 1) await pass(200 * S, 200 * S);
  assert.equal(caught.length, 3);
  await pass(5 * S, 0);
  await pass(200 * S, 200 * S);
  assert.equal(caught.length, 4);
});

test("stops listening the moment she is sent away", async () => {
  let heardUntil: AbortSignal | undefined;
  let judged = 0;
  const mummy = createMummy({
    waits: { idleMs: 1, siteMs: 1, againMs: 0 }, idleMs: async () => 10_000, say: async () => {}, scold: async () => "बेटा?",
    hear: (signal) => new Promise((done) => { heardUntil = signal; signal.addEventListener("abort", () => done("half a senten")); }),
    judge: async () => { judged += 1; return { verdict: "back", minutes: 2, job: "", line: "" }; }, handOver: async () => {}, onDone: () => {}, onChange: () => {},
  });
  void mummy.start({ goal: "x", minutes: 5 });
  const looking = mummy.look();
  while (!heardUntil) await new Promise((next) => setImmediate(next));
  mummy.stop();
  await looking;
  assert.deepEqual([heardUntil.aborted, judged, mummy.get()], [true, 0, null]);
});

test("comes only when she is called", () => {
  assert.deepEqual(readCall("Mummy ko bulao"), { goal: "" });
  assert.deepEqual(readCall("मम्मी को बुलाओ।"), { goal: "" });
  assert.deepEqual(readCall("mummy ko bulao, resume bhejna hai"), { goal: "resume bhejna hai" });
  for (const text of ["Mummy ko call karna hai", "Mummy ke liye saree dhundo", "mom's birthday cake order karo"]) assert.equal(readCall(text), null, text);
});

test("knows when an answer is over", () => {
  const quiet = (count: number) => Array<number>(count).fill(0.001);
  assert.equal(isAnswerOver(quiet(59)), false);
  assert.equal(isAnswerOver(quiet(60)), true);
  assert.equal(isAnswerOver([...quiet(20), 0.1, 0.1, ...quiet(12)]), false);
  assert.equal(isAnswerOver([...quiet(20), 0.1, 0.1, ...quiet(13)]), true);
});

test("makes a recording quieter without breaking it", () => {
  const sound = Buffer.alloc(200);
  for (let at = 0; at < 200; at += 2) sound.writeInt16LE(10_000, at);
  const wav = toWav(sound);
  const soft = atVolume(wav, 0.5);
  assert.deepEqual(soft.subarray(0, 44), wav.subarray(0, 44));
  assert.ok(Math.abs(loudness(soft.subarray(44)) - 5000 / 32768) < 0.001);
});
