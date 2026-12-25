import assert from "node:assert/strict";
import { test } from "node:test";
import { type Job, cutLine, flying, isCut, kitesOf, reachedGoal, thisWeek, watchCuts, writtenCut } from "../src/sky.ts";

const DAY = 86_400_000;
const NOW = new Date(2030, 0, 16, 18, 0).getTime(); // a Wednesday
const job = (id: string, update: Partial<Job> = {}): Job => ({
  id, title: id, status: "done", putOffDays: 0, stepDoneAt: null, addedAt: NOW - 60_000, startedAt: NOW - 60_000, endedAt: NOW, isRoutine: false, result: { yourStep: null }, ...update,
});
const step = { yourStep: { text: "Press send", minutes: 2 } };

test("a job is cut only once nothing of it is left", () => {
  assert.equal(isCut(job("a")), true);
  assert.equal(isCut(job("a", { result: step })), false);
  assert.equal(isCut(job("a", { result: step, stepDoneAt: NOW })), true);
  for (const status of ["failed", "stopped", "working"] as const) assert.equal(isCut(job("a", { status })), false, status);
  // The finish time is saved a moment after the result, and the kite needs both.
  assert.equal(isCut(job("a", { endedAt: null })), false);
  assert.equal(isCut(job("daily weather", { isRoutine: true })), false);
});

test("a kite knows who cut it, how long it hung and what it took", () => {
  const [ours] = kitesOf([job("a", { putOffDays: 60 })]);
  assert.deepEqual([ours.isYours, ours.hungDays, ours.tookMs, ours.yourMinutes], [false, 60, 60_000, null]);
  const [yours] = kitesOf([job("a", { putOffDays: 7, result: step, addedAt: NOW - 3 * DAY, stepDoneAt: NOW })]);
  assert.deepEqual([yours.isYours, yours.hungDays, yours.yourMinutes], [true, 10, 2]);
  // Kitefall never looked at this one, so its minutes were only a placeholder.
  assert.equal(kitesOf([job("a", { startedAt: null, result: step, stepDoneAt: NOW })])[0].yourMinutes, null);
});

test("the first one after quiet days is a comeback, and the first one ever is not", () => {
  const kites = kitesOf([job("first", { endedAt: NOW - 9 * DAY }), job("next day", { endedAt: NOW - 8 * DAY }), job("back"), job("after", { endedAt: NOW + 1000 })]);
  assert.deepEqual(kites.map(({ title, isComeback }) => [title, isComeback]), [["after", false], ["back", true], ["next day", false], ["first", false]]);
});

test("the week starts on Monday", () => {
  const kites = kitesOf([job("sunday", { endedAt: new Date(2030, 0, 13, 23, 59).getTime() }), job("monday", { endedAt: new Date(2030, 0, 14, 0, 0).getTime() }), job("today")]);
  assert.deepEqual(thisWeek(kites, NOW).map(({ title }) => title), ["today", "monday"]);
});

test("open work flies, the easiest for the user first", () => {
  const long = job("long", { result: { yourStep: { text: "x", minutes: 30 } } });
  const quick = job("quick", { result: step });
  const busy = job("busy", { status: "working", endedAt: null, result: null });
  assert.deepEqual(flying([busy, long, job("cut"), job("failed", { status: "failed" }), quick], NOW).map(({ title, minutes }) => [title, minutes]), [["quick", 2], ["long", 30], ["busy", null]]);
});

test("tells about each cut once, even if the tick is taken back and given again", () => {
  const cuts: string[] = [];
  const look = watchCuts((kites) => cuts.push(kites.map(({ title }) => title).join("+")), [job("old")]);
  const open = job("mine", { result: step });
  look([job("old"), open]);
  look([job("old"), { ...open, stepDoneAt: NOW }]);
  look([job("old"), open]);
  look([job("old"), { ...open, stepDoneAt: NOW }, job("b"), job("c")]);
  assert.deepEqual(cuts, ["mine", "c+b"]);
});

test("the goal is reached once, by the cut that gets there", () => {
  const kites = kitesOf(["a", "b", "c"].map((id, index) => job(id, { endedAt: NOW + index })));
  const [c, b, a] = kites;
  assert.equal(reachedGoal([b], [b, a], 3, NOW), false);
  assert.equal(reachedGoal([c], kites, 3, NOW), true);
  assert.equal(reachedGoal([c, b], kites, 2, NOW), true);
  assert.equal(reachedGoal([c], kites, 2, NOW), false);
  assert.equal(reachedGoal([a], [a], 0, NOW), false);
});

test("says only what is true, and never scolds", () => {
  const [kite] = kitesOf([job("Form", { putOffDays: 60 })]);
  assert.equal(cutLine(kite, null), "Cut loose! That one hung over you for 2 months.");
  assert.equal(cutLine({ ...kite, hungDays: 1 }, { goal: 5, treat: "Biryani" }), "Cut loose! That one hung over you for 1 day. That makes 5 this week. Time for your treat: Biryani.");
  assert.match(writtenCut(kite), /Form\nIt hung over you for 2 months\. Now it’s gone\.$/);
  assert.equal(cutLine(kite, null, true), "Cut loose! 2 महीने से लटका था, कट गया।");
  assert.equal(cutLine({ ...kite, hungDays: 0 }, null, true), "Cut loose! कट गया।");
  assert.match(cutLine({ ...kite, isComeback: true }, null, true), /वापसी/);
  assert.match(cutLine(kite, { goal: 5, treat: "Biryani" }, true), /5 पतंगें पूरी। अब इनाम का time: Biryani।$/);
  assert.equal(writtenCut(kite, true), "🪁 *Cut loose!* Form\n2 mahine se latka tha, ab kat gaya.");
});
