import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { popupCommand } from "../src/popup.ts";
import { type Ring, createRinger } from "../src/ring.ts";
import { findNumber, readNumber, spokenQuestion, writtenQuestion } from "../src/ring-words.ts";
import { type Routine, openRoutines } from "../src/routines.ts";

const MINUTE = 60_000;
const mumma: Routine = { id: "00000000-0000-4000-8000-000000000001", language: "Hinglish", title: "Mumma ko call", details: "Diwali ke baare mein", when: "2999-01-01T20:00:00", said: "", from: "laptop", isOnce: true, reminder: { person: "Mumma", isExact: false }, moment: null, step: null, addedAt: 0, cameAt: 0, putOffDays: 0, moves: [] };
const water: Routine = { ...mumma, id: "00000000-0000-4000-8000-000000000002", title: "Paani peena", reminder: { person: "", isExact: false } };

function setUp() {
  let time = 0;
  const log: string[] = [];
  const ringer = createRinger({
    now: () => time, ask: (ring) => log.push(`ask ${ring.title} ${ring.mood}`), quiet: () => {}, numberOf: () => "+919200700000", write: async () => "Kaisi ho?",
    begin: ({ title, moves }) => log.push(`begin ${title}: ${moves[0]?.text}`), handOver: ({ title }) => log.push(`do ${title}`), leave: ({ title }) => log.push(`leave ${title}`), settle: (id) => log.push(`settle ${id.at(-1)}`), onDone: ({ title }) => log.push(`done ${title}`), onChange: () => {},
  });
  return { ringer, log, pass: (minutes: number) => { time += minutes * MINUTE; ringer.look(); } };
}

test("a call is made ready, and Kitefall comes back to ask how it went", async () => {
  const { ringer, log, pass } = setUp();
  ringer.add(mumma, 2 * MINUTE);
  await ringer.answer({ kind: "call" });
  assert.deepEqual([ringer.get()?.mood, ringer.get()?.number], ["calling", "+919200700000"]);
  pass(11);
  assert.equal(ringer.get()?.mood, "checking");
  await ringer.answer({ kind: "done" });
  assert.equal(ringer.get(), null);
  assert.deepEqual(log, ["ask Mumma ko call asking", "ask Mumma ko call checking", "done Mumma ko call", "settle 1"]);
});

test("a message is written but never sent by itself", async () => {
  const { ringer } = setUp();
  ringer.add(mumma, 0);
  await ringer.answer({ kind: "message" });
  assert.deepEqual([ringer.get()?.mood, ringer.get()?.message], ["message", "Kaisi ho?"]);
});

test("later brings it back after that long", async () => {
  const { ringer, pass } = setUp();
  ringer.add(water, 0);
  await ringer.answer({ kind: "later", minutes: 15 });
  assert.equal(ringer.get(), null);
  pass(14);
  assert.equal(ringer.get(), null);
  pass(1);
  assert.equal(ringer.get()?.mood, "asking");
});

test("without an answer it asks three times, then waits on the list", () => {
  const { ringer, log, pass } = setUp();
  ringer.add(mumma, 2 * MINUTE);
  pass(2);
  pass(10);
  pass(20);
  assert.equal(ringer.get(), null);
  assert.deepEqual(log, [...Array(3).fill("ask Mumma ko call asking"), "leave Mumma ko call", "settle 1"]);
});

test("two at the same time come one after the other", async () => {
  const { ringer } = setUp();
  ringer.add(mumma, 0);
  ringer.add(water, 0);
  assert.equal(ringer.get()?.title, "Mumma ko call");
  await ringer.answer({ kind: "skip" });
  assert.equal(ringer.get()?.title, "Paani peena");
  assert.equal(await ringer.answer({ kind: "call" }), false);
  ringer.drop(water.id);
  assert.equal(ringer.get(), null);
  assert.equal(await ringer.answer({ kind: "done" }), false);
});

test("a reminder speaks up two minutes early, once, and survives a restart", async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-ring-"));
  try {
    const rings: number[] = [];
    const file = join(folder, "later.json");
    const open = () => openRoutines(file, () => assert.fail("a reminder is not a job"), (_, at) => rings.push(at), () => {});
    const at = Date.parse(mumma.when);
    const first = await open();
    first.add(mumma);
    first.look(at - 2 * MINUTE - 1);
    assert.equal(rings.length, 0);
    first.look(at - 2 * MINUTE);
    first.look(at);
    assert.deepEqual(rings, [at]);
    await new Promise((done) => setTimeout(done, 100));
    const second = await open();
    second.start();
    second.look(at + MINUTE);
    assert.equal(rings.length, 2);
    second.settle(second.list()[0].id);
    assert.equal(second.list().length, 0);
    await new Promise((done) => setTimeout(done, 100));
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("what repeats is not lost while the laptop is off, and comes once", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-daily-"));
  const file = join(folder, "later.json");
  const [rings, ran]: [number[], string[]] = [[], []];
  const open = async () => { const routines = await openRoutines(file, ({ title }) => ran.push(title), (_, at) => rings.push(at), () => {}); t.after(routines.stop); routines.start(); return routines; };
  /** Saving goes on behind the scenes, and takes longer on a busy computer. */
  async function saved(isIt: (cameAt: number) => boolean) {
    for (let tries = 0; tries < 400 && !isIt(JSON.parse(await readFile(file, "utf8"))[0].cameAt ?? 0); tries++) await new Promise((done) => setTimeout(done, 5));
  }
  t.after(() => rm(folder, { recursive: true }));
  const on = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
  const daily = { ...water, when: "0 20 * * *", isOnce: false, addedAt: on(26, 9) };
  await writeFile(file, JSON.stringify([daily]));

  const first = await open();
  first.look(on(26, 19, 57));
  assert.deepEqual(rings, []);
  first.look(on(26, 19, 58)); first.look(on(26, 20));
  assert.deepEqual(rings, [on(26, 20)], "two minutes early, and once");
  first.look(on(27, 21));
  assert.deepEqual(rings.slice(1), [on(27, 20)], "asleep at eight, opened at nine");
  await saved((at) => at === on(27, 20));
  const second = await open();
  second.look(on(27, 22));
  assert.equal(rings.length, 2, "a restart doesn't ask again");
  second.look(on(29, 8));
  assert.equal(rings.length, 2, "yesterday's is over");
  second.look(on(29, 23));
  assert.equal(rings.at(-1), on(29, 20));
  await saved((at) => at === on(29, 20));

  const now = new Date();
  const [hourAgo, dayAgo] = [new Date(now.getTime() - 60 * MINUTE), now.getTime() - 24 * 60 * MINUTE];
  const report = { ...daily, reminder: null, title: "Report", when: `${hourAgo.getMinutes()} ${hourAgo.getHours()} * * *`, addedAt: dayAgo };
  await writeFile(file, JSON.stringify([report, { ...report, id: mumma.id, title: "New one", addedAt: now.getTime() }]));
  await open();
  await saved((at) => at > 0);
  await open();
  assert.deepEqual(ran, ["Report"], "work that was missed starts once");
});

test("today's question takes the place of yesterday's about the same thing", () => {
  const { ringer, log } = setUp();
  ringer.add(water, MINUTE); ringer.add(mumma, MINUTE);
  ringer.add(water, 5 * MINUTE);
  assert.equal(ringer.get()?.at, 5 * MINUTE);
  ringer.drop(water.id);
  assert.equal(ringer.get()?.title, "Mumma ko call");
  ringer.drop(mumma.id);
  assert.equal(ringer.get(), null, "nothing is asked twice");
  assert.equal(log.filter((line) => line.startsWith("ask Paani")).length, 2);
});

test("finds and reads phone numbers", () => {
  assert.equal(readNumber("092007 00000"), "+919200700000");
  assert.equal(readNumber("+44 20 7946 0000"), "+442079460000");
  assert.equal(readNumber("12"), null);
  assert.equal(findNumber("mumma", [{ label: "Mumma’s number", value: "92007 00000" }]), "+919200700000");
  assert.equal(findNumber("Papa", [{ label: "Mumma’s number", value: "92007 00000" }]), null);
  assert.equal(findNumber("", [{ label: "’s number", value: "92007 00000" }]), null);
});

test("asks about a person and a thing differently", () => {
  const ring = { language: "Hinglish", person: "Mumma", title: "Mumma ko call", mood: "asking", at: Date.now() } as Ring;
  assert.match(spokenQuestion({ ...ring, language: "English" }), /time to call Mumma\. Do you want to call now, or send a message/);
  assert.match(spokenQuestion(ring), /Mumma को call .* message/);
  assert.match(writtenQuestion({ ...ring, person: "", title: "Dawai lena" }), /^Dawai lena/);
  assert.match(writtenQuestion({ ...ring, mood: "checking" }), /baat ho gayi/);
});

test("the pop-up treats a reminder's words as words", () => {
  const choices = ["call", "message", "later", "done"].map((name) => ({ name, label: name }));
  const nasty = '-u low" & (do shell script "x") <b>';
  const mac = popupCommand("Kitefall", nasty, choices, true);
  assert.deepEqual(mac.args.slice(2), ["Kitefall", nasty, "later", "message", "call"]);
  assert.ok(!mac.args[1].includes("shell"));
  const ubuntu = popupCommand("Kitefall", nasty, choices, false);
  assert.deepEqual(ubuntu.args.slice(-3), ["--", "Kitefall", '-u low" &amp; (do shell script "x") &lt;b&gt;']);
});

const move = { text: "Open the file and write the title", say: "Just open the file and write the title.", minutes: 2 };
const assignment: Routine = { ...water, language: "English", title: "Assignment", when: "", moment: { kind: "site", name: "YouTube", site: "youtube.com" }, moves: [move] };
test("what waited for a moment starts with its first small step, and is off the list", async () => {
  const { ringer, log } = setUp();
  ringer.add(assignment, 0);
  await ringer.answer({ kind: "going" });
  assert.equal(ringer.get(), null);
  assert.deepEqual(log, ["ask Assignment asking", "settle 2", "begin Assignment: Open the file and write the title"]);
});
test("how long it was put off grows while it waits", () => {
  const { ringer, pass } = setUp();
  pass(5 * 24 * 60);
  ringer.add({ ...assignment, putOffDays: 14, addedAt: 2 * 24 * 60 * MINUTE }, 0);
  assert.equal(ringer.get()?.putOffDays, 17);
});
test("the question names what just happened and the first small step", () => {
  const { ringer } = setUp();
  ringer.add(assignment, 0);
  const ring = ringer.get() as Ring;
  assert.equal(spokenQuestion(ring), "YouTube is open. You wanted to do this first: Assignment. Just open the file and write the title. Start now, or in ten minutes?");
  assert.equal(writtenQuestion(ring), "YouTube is open. First: Assignment.\nStart with this, about 2 min: Open the file and write the title");
  assert.match(spokenQuestion({ ...ring, moment: { kind: "back" }, moves: [] }), /^Welcome back\. You wanted to do this first: Assignment\. Start now/);
  assert.match(writtenQuestion({ ...ring, person: "Rohit" }), /^YouTube is open\. Call Rohit now, or send a message/);
});
test("a plan for a moment survives a restart, has no clock, and is reached by its moment", async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-later-"));
  const file = join(folder, "later.json");
  const rung: string[] = [], ran: string[] = [];
  const open = () => openRoutines(file, ({ title }) => ran.push(title), ({ title, moves }) => rung.push(`${title} ${moves.length}`), () => {});
  const first = await open();
  const { id: _, addedAt: __, moves: ___, ...plan } = { ...assignment, putOffDays: 14 };
  const nudge = first.add(plan);
  const job = first.add({ ...plan, title: "Find deals", reminder: null });
  first.prepare(nudge, [move]);
  // It is written in the background, which takes longer on a busy laptop.
  for (let tries = 0; tries < 100 && !(await readFile(file, "utf8").catch(() => "")).includes(move.text); tries++) await new Promise((done) => setTimeout(done, 30));
  const again = await open();
  again.start();
  again.look(Date.parse("2999-01-02"));
  assert.equal(again.list()[0].putOffDays, 14);
  assert.deepEqual([rung, ran, again.list().map(({ next }) => next)], [[], [], [null, null]]);
  again.reach(nudge);
  again.reach(job);
  assert.deepEqual([rung, ran], [["Assignment 1"], ["Find deals"]]);
  assert.deepEqual(again.list().map(({ title }) => title), ["Assignment"], "the job is done, the reminder waits for an answer");
  again.settle(nudge);
  assert.deepEqual(again.list(), []);
  await new Promise((done) => setTimeout(done, 80));
  await rm(folder, { recursive: true });
});

test("ticking the step while it is being asked about closes it once, and the next one stays", async () => {
  const { ringer, log } = setUp();
  const step = { ...water, step: { taskId: "bill", lastDate: "2999-01-01" } };
  ringer.add(step, 0);
  ringer.add(mumma, 0);
  // What the job list does when the step is ticked.
  ringer.drop(step.id);
  assert.equal(ringer.get()?.title, mumma.title);
  await ringer.answer({ kind: "done" });
  assert.equal(ringer.get(), null);
  assert.equal(log.filter((line) => line.startsWith("settle")).length, 1);
});

test("a reminder that comes late says what it was for, not that it is almost time", () => {
  const ring = { ...mumma, language: "English" as const, person: "Mumma", mood: "asking" as const, at: Date.parse("2026-12-26T20:00:00") };
  const hourLater = ring.at + 60 * MINUTE;
  assert.match(writtenQuestion(ring, ring.at - MINUTE), /^It’s almost 8:00/);
  assert.match(writtenQuestion(ring, hourLater), /^This was for 8:00.*Call Mumma now/);
  assert.match(spokenQuestion(ring, hourLater), /^You wanted to call Mumma at 8:00/);
});
