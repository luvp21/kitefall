import assert from "node:assert/strict";
import { test } from "node:test";
import { planLastDates, readLastDate, remindAt } from "../src/last-dates.ts";
import type { Routine } from "../src/routines.ts";
import type { Task } from "../src/tasks.ts";
import { spokenQuestion, writtenQuestion } from "../src/ring-words.ts";

const now = new Date(2026, 11, 25, 18, 0).getTime();
const bill = (more: Partial<Task> = {}) => ({
  id: "bill", title: "See what the bill needs", note: { id: "n", text: "", from: "laptop", isSpoken: false, language: "English" }, stepDoneAt: null, due: "2026-12-31",
  result: { isDone: true, summary: "", details: "", files: [], yourStep: { text: "Pay ₹3,058.50 at the office.", minutes: 10, lastDate: "2026-12-31" } }, ...more,
}) as unknown as Task;
const kept = (taskId: string) => ({ id: `for ${taskId}`, step: { taskId, lastDate: "2026-12-31" } }) as Pick<Routine, "id" | "step">;

test("only a real date that is still ahead counts as a last date", () => {
  assert.equal(readLastDate("2026-12-31", now), "2026-12-31");
  assert.equal(readLastDate("2026-12-25", now), "2026-12-25");
  for (const wrong of ["", "31 December", "2026-02-30", "2026-12-24", "2036-01-01", null]) assert.equal(readLastDate(wrong, now), null, String(wrong));
});

test("it speaks up the morning before, then on the last morning, and then no more", () => {
  assert.equal(remindAt("2026-12-31", now), "2026-12-30T10:00:00");
  assert.equal(remindAt("2026-12-26", now), "2026-12-26T10:00:00");
  // Just dealt with, two minutes early: it must not come straight back.
  assert.equal(remindAt("2026-12-31", new Date(2026, 11, 30, 9, 58).getTime()), "2026-12-31T10:00:00");
  assert.equal(remindAt("2026-12-25", now), null);
});

test("every open step with a last date has one reminder, and a finished one has none", () => {
  const { add, remove } = planLastDates([bill()], [], now);
  assert.deepEqual([add[0].when, add[0].details, add[0].step, remove], ["2026-12-30T10:00:00", "Pay ₹3,058.50 at the office.", { taskId: "bill", lastDate: "2026-12-31" }, []]);
  assert.deepEqual(planLastDates([bill()], [kept("bill")], now), { add: [], remove: [] });
  assert.deepEqual(planLastDates([bill({ stepDoneAt: now })], [kept("bill")], now), { add: [], remove: ["for bill"] });
  assert.deepEqual(planLastDates([], [kept("bill"), { id: "call mum", step: null }], now), { add: [], remove: ["for bill"] });
});

test("the reminder says what to do and which day it is", () => {
  const ring = { person: "", title: "See what the bill needs", details: "Pay ₹3,058.50 at the office.", mood: "asking" as const, at: now, language: "English" as const, moment: null, moves: [], step: { taskId: "bill", lastDate: "2999-12-31" } };
  assert.equal(writtenQuestion(ring), "Tomorrow is the last day for this: Pay ₹3,058.50 at the office. Do it now, or a little later?");
  assert.match(spokenQuestion({ ...ring, language: "Hinglish" }), /आखिरी दिन/);
});
