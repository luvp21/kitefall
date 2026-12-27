import assert from "node:assert/strict";
import { test } from "node:test";
import type { Incoming } from "../src/line.ts";
import { createPhone } from "../src/phone.ts";
import { type Task, createTasks } from "../src/tasks.ts";
import { closingWords, hasWaited, noteWait, timeFor } from "../src/waited.ts";

const at = (clock: string, day = "2026-12-26") => Date.parse(`${day}T${clock}:00`);
const job = { repeat: "once" as const, time: "20:00", date: "2026-12-26", weekday: "", inMinutes: 0 };
const HOUR = 60 * 60_000;

test("a time is read from when the message was sent, not from when the laptop opened", () => {
  const isReminder = { ...job, reminder: { person: "Mumma", isExact: false } };
  assert.equal(timeFor(isReminder, at("15:00"), at("18:00"))?.when, "2026-12-26T20:00:00", "still ahead");
  assert.equal(timeFor(isReminder, at("15:00"), at("21:00"))?.when, "2026-12-26T20:00:00", "it rings late, and not tomorrow");
  assert.equal(timeFor({ ...isReminder, date: "" }, at("15:00"), at("21:00"))?.when, "2026-12-26T20:00:00");
  assert.equal(timeFor({ ...job, reminder: null }, at("15:00"), at("21:00")), null, "Kitefall's own work starts now");
  assert.equal(timeFor({ ...job, reminder: null, repeat: "daily" }, at("15:00"), at("21:00"))?.when, "0 20 * * *");
});

test("only what the wait changed is noted, and a last date that passed is asked about first", () => {
  assert.equal(noteWait({ details: "Find a cooker", due: null }, at("09:00"), at("21:00")), "Find a cooker");
  assert.match(noteWait({ details: "Bring it today", due: null }, at("23:00"), at("08:00", "2026-12-27")), /^Bring it today\n.*26 December/);
  const late = noteWait({ details: "Electricity bill", due: "2026-12-26" }, at("23:00"), at("08:00", "2026-12-27"));
  assert.match(late, /last date, 2026-12-26, has passed.*ask_user/s);
  assert.doesNotMatch(noteWait({ details: "Bill", due: "2026-12-27" }, at("23:00"), at("08:00", "2026-12-27")), /has passed/, "the last day itself is still in time");
  assert.equal(noteWait({ details: "Is this old bill paid?", due: "2025-08-28" }, at("09:00"), at("09:01")), "Is this old bill paid?", "it was over long before they asked");
});

test("what was sent before the laptop was opened has waited, however short that was", () => {
  const sentAt = at("12:00"), now = sentAt + 20_000;
  assert.equal(hasWaited({ sentAt }, now), false);
  assert.equal(hasWaited({ sentAt }, now, sentAt + 15_000), true, "the lid was closed for a moment");
  assert.equal(hasWaited({ sentAt }, now, sentAt - 5000), false);
  assert.equal(hasWaited({ sentAt, about: "1" }, now, now), false, "a button belongs to its question");
});

const over = (status: Task["status"], more: Partial<Task> = {}) => ({ status, question: null, result: null, stepDoneAt: null, sent: [], ...more }) as unknown as Task;
test("the last line counts what became of everything", () => {
  assert.equal(closingWords([over("done"), over("done"), over("failed")], "English"), "All 3 jobs that waited for the laptop: 2 done, 1 not finished.");
  const ready = over("done", { result: { yourStep: { kind: "pay" } } } as unknown as Partial<Task>);
  assert.equal(closingWords([over("done"), ready], "English"), "Both jobs that waited for the laptop: 1 done, 1 ready for your part.");
});

test("messages that waited are all started, told as one, and finished with one line", async () => {
  const sent: string[] = [];
  const given: { text: string; sentAt: number }[] = [];
  let settled = 0;
  const shown: (readonly string[])[] = [];
  const wrote = (text: string, age: number): Incoming => ({ text, sentAt: Date.now() - age, voice: async () => null, files: async () => [], settled: async () => { settled += 1; } });
  let inbox = [wrote("status", 3 * HOUR), wrote("fill the form", 3 * HOUR), wrote("yes", 2 * HOUR), wrote("find a cooker", HOUR)];
  const tasks = createTasks(async () => ({ isDone: true, summary: "ok", details: "", files: [] }), (list) => phone?.review(list));
  const phone: ReturnType<typeof createPhone> = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", openFile: async () => null, attach: async (name) => name, answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    arrived: (messages) => { shown.push(messages.map(({ text }) => text)); return (index, text, ids) => { shown.push([`${index}`, text, `${ids.length}`]); }; },
    give: async (text, _, _files, sentAt) => { given.push({ text, sentAt }); tasks.add([{ title: text, details: "" }], { from: "phone" }); return { now: [text], later: [] }; },
  });
  phone.start();
  for (let tries = 0; tries < 200 && !sent.some((text) => text.startsWith("Both")); tries++) await new Promise((done) => setTimeout(done, 5));
  phone.stop();
  assert.deepEqual(given.map(({ text }) => text), ["fill the form", "find a cooker"], "an old yes or status means nothing any more");
  assert.ok(Date.now() - given[0].sentAt >= 3 * HOUR);
  assert.match(sent[0], /laptop is back.*2 messages/s);
  assert.equal(sent.filter((text) => /laptop is on it/.test(text)).length, 1, "one answer for all of them");
  assert.equal(sent.at(-1), "Both jobs that waited for the laptop: 2 done.");
  assert.equal(settled, 4);
  assert.deepEqual(shown, [["fill the form", "find a cooker"], ["0", "fill the form", "1"], ["1", "find a cooker", "1"]], "the board shows the messages first, and then the jobs in them");
});

test("after a short sleep new work has waited, but a reply goes to what it answers", async () => {
  const sent: string[] = [], shown: string[][] = [];
  const wrote = (text: string): Incoming => ({ text, sentAt: Date.now() - 10_000, voice: async () => null, files: async () => [] });
  let inbox = [wrote("stop"), wrote("fill the form"), wrote("yes")];
  const tasks = createTasks(async () => ({ isDone: true, summary: "ok", details: "", files: [] }), (list) => phone?.review(list));
  const phone: ReturnType<typeof createPhone> = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", openFile: async () => null, attach: async (name) => name, answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, awakeSince: () => Date.now() - 1000, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    arrived: (messages) => { shown.push(messages.map(({ text }) => text)); return () => {}; },
    give: async (text) => { tasks.add([{ title: text, details: "" }], { from: "phone" }); return { now: [text], later: [] }; },
  });
  phone.start();
  for (let tries = 0; tries < 200 && !sent.some((text) => /no open question/.test(text)); tries++) await new Promise((done) => setTimeout(done, 5));
  phone.stop();
  assert.deepEqual(shown, [["fill the form"]]);
  assert.match(sent[0], /laptop is back/);
  assert.ok(sent.some((text) => /no open question/.test(text)), "a yes is still answered");
});
