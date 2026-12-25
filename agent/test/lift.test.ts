import assert from "node:assert/strict";
import { test } from "node:test";
import { type Help, type Lift, askLine, createLift } from "../src/lift.ts";
import { readStuck } from "../src/lift-words.ts";
import { isAnswerOver, loudness, toWav } from "../src/room.ts";

const S = 1000;
const move = (text: string, minutes = 1) => ({ text, say: `बोलो ${text}`, minutes });
function setUp({ heard = "", help }: { heard?: string; help?: Help } = {}) {
  const at = { now: 1_000_000, idle: 0 };
  const said: string[] = [], jobs: string[] = [], ticked: string[] = [];
  const lift = createLift({
    quietMs: 90 * S, now: () => at.now, idleMs: async () => at.idle, say: async (line) => { said.push(line); }, hush: () => {}, hear: async () => heard,
    cut: async () => [move("open mail"), move("attach"), move("send", 3)], help: async () => help ?? { kind: "going", line: "ठीक है" },
    handOver: async (job) => { jobs.push(job); }, onDone: (id) => { if (id) ticked.push(id); }, onChange: () => {},
  });
  const pass = async (ms: number, idle: number) => { at.now += ms; at.idle = idle; await lift.look(); };
  const now = () => lift.get() as Lift;
  return { lift, pass, said, jobs, ticked, now };
}

test("goes move by move, then ticks the step", async () => {
  const { lift, said, ticked, now, pass } = setUp();
  await lift.start("send resume", "t1");
  assert.deepEqual([now().at, now().mood, said], [0, "going", ["बोलो open mail"]]);
  await lift.done();
  await lift.done();
  assert.equal(ticked.length, 0);
  await lift.done();
  assert.deepEqual([ticked, now().mood], [["t1"], "over"]);
  await pass(21 * S, 0);
  assert.equal(lift.get(), null);
});

test("makes a move smaller when it is too much, and keeps the rest", async () => {
  const { lift, now } = setUp({ heard: "samajh nahi aa raha", help: { kind: "smaller", line: "बस एक line", moves: [move("write hi")] } });
  await lift.start("x");
  await lift.done();
  await lift.ask();
  assert.deepEqual(now().moves.map(({ text }) => text), ["open mail", "write hi", "send"]);
  assert.deepEqual([now().at, now().mood, now().heard], [1, "going", "samajh nahi aa raha"]);
});

test("gives the job to Kitefall when asked, without ticking it", async () => {
  const { lift, jobs, ticked } = setUp({ help: { kind: "hand_over", line: "मैं करता हूँ", job: "make the resume" } });
  await lift.start("x", "t1");
  await lift.answer("tum kar do");
  assert.deepEqual([jobs, ticked, lift.get()], [["make the resume"], [], null]);
});

test("asks once when it goes quiet, after the time the move needs", async () => {
  const { lift, pass, said } = setUp();
  const asked = () => said.filter((line) => line === askLine("English")).length;
  await lift.start("x");
  await pass(80 * S, 80 * S);
  assert.equal(asked(), 0);
  await pass(15 * S, 95 * S);
  assert.equal(asked(), 1);
  await pass(200 * S, 295 * S);
  assert.equal(asked(), 1);
  await lift.done();
  await lift.done();
  await pass(120 * S, 120 * S);
  assert.equal(asked(), 1, "a three minute move is given three minutes");
  await pass(70 * S, 190 * S);
  assert.equal(asked(), 2);
});

test("rests when it is not the time, and comes back by itself", async () => {
  const { lift, pass, said, now } = setUp({ help: { kind: "pause", line: "आराम करो", minutes: 20 } });
  await lift.start("x");
  await lift.answer("sir dard hai");
  await pass(19 * 60 * S, 0);
  assert.equal(now().mood, "resting");
  await pass(61 * S, 0);
  assert.deepEqual([now().mood, said.at(-1)], ["going", "बोलो open mail"]);
});

test("tapping or stopping ends the listening at once", async () => {
  let ears: AbortSignal | undefined;
  let helped = 0;
  const lift = createLift({
    quietMs: 1, idleMs: async () => 0, say: async () => {}, hush: () => {}, cut: async () => [move("a"), move("b")],
    hear: (signal) => new Promise((done) => { ears = signal; signal.addEventListener("abort", () => done("half a senten")); }),
    help: async () => { helped += 1; return { kind: "going", line: "ठीक" }; }, handOver: async () => {}, onDone: () => {}, onChange: () => {},
  });
  await lift.start("x");
  const asking = lift.ask();
  while (!ears) await new Promise((next) => setImmediate(next));
  await lift.done();
  await asking;
  assert.deepEqual([ears.aborted, helped, lift.get()?.at], [true, 0, 1]);
});

test("knows a cry for a push from an ordinary job", () => {
  assert.deepEqual(readStuck("Resume bhejna hai, shuru nahi ho raha"), { goal: "Resume bhejna hai" });
  assert.deepEqual(readStuck("get me started on the lab report"), { goal: "the lab report" });
  assert.deepEqual(readStuck("Lab report शुरू नहीं हो रहा है।"), { goal: "Lab report" });
  assert.deepEqual(readStuck("shuru karwao"), { goal: "" });
  for (const text of ["Laptop start nahi ho raha, repair wala dhundo", "Resume bana do", "Project ka server start karo", "Mummy ko call karna hai"]) assert.equal(readStuck(text), null, text);
});

test("knows when an answer is over", () => {
  const quiet = (count: number) => Array<number>(count).fill(0.001);
  assert.equal(isAnswerOver(quiet(59)), false);
  assert.equal(isAnswerOver(quiet(60)), true);
  assert.equal(isAnswerOver([...quiet(20), 0.1, 0.1, ...quiet(12)]), false);
  assert.equal(isAnswerOver([...quiet(20), 0.1, 0.1, ...quiet(13)]), true);
  assert.equal(loudness(toWav(Buffer.alloc(200)).subarray(44)), 0);
});
