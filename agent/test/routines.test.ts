import assert from "node:assert/strict";
import { test } from "node:test";
import { readReminderWhen, readWhen } from "../src/routines.ts";

const said = { repeat: "now", time: "", date: "", weekday: "" } as const;

test("turns plain times into the right clock", () => {
  assert.equal(readWhen(said), null);
  assert.deepEqual(readWhen({ ...said, repeat: "daily", time: "21:00" }), { when: "0 21 * * *", isOnce: false });
  assert.deepEqual(readWhen({ ...said, repeat: "weekdays", time: "9:05" }), { when: "5 9 * * 1-5", isOnce: false });
  assert.deepEqual(readWhen({ ...said, repeat: "weekly", time: "08:30", weekday: "sunday" }), { when: "30 8 * * 0", isOnce: false });
  assert.deepEqual(readWhen({ ...said, repeat: "once", time: "09:00", date: "2999-01-31" }), { when: "2999-01-31T09:00:00", isOnce: true });
});

test("a time that is missing, wrong or over starts the job now", () => {
  for (const time of ["", "9 pm", "25:00"]) assert.equal(readWhen({ ...said, repeat: "daily", time }), null);
  assert.equal(readWhen({ ...said, repeat: "once", time: "09:00", date: "2020-01-01" }), null);
  assert.equal(readWhen({ ...said, repeat: "weekly", time: "09:00", weekday: "someday" }), null);
});

test("a wait counts from now, whatever else was filled in", () => {
  const now = Date.parse("2026-01-01T10:00:00Z");
  assert.deepEqual(readWhen({ ...said, repeat: "once", inMinutes: 10 }, now), { when: "2026-01-01T10:10:00.000Z", isOnce: true });
});

test("a reminder with a time waits for it, whatever the model made of the rest", () => {
  const now = new Date(2030, 0, 31, 19, 30).getTime();
  assert.deepEqual(readReminderWhen({ ...said, time: "20:00" }, now), { when: "2030-01-31T20:00:00", isOnce: true });
  assert.deepEqual(readReminderWhen({ ...said, repeat: "once", time: "08:00" }, now), { when: "2030-02-01T08:00:00", isOnce: true });
  assert.deepEqual(readReminderWhen({ ...said, repeat: "daily", time: "21:00" }, now), { when: "0 21 * * *", isOnce: false });
  assert.equal(readReminderWhen(said, now), null);
});
