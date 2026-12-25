import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { popupCommand } from "../src/popup.ts";
import { type Ring, createRinger } from "../src/ring.ts";
import { findNumber, readNumber, spokenQuestion, writtenQuestion } from "../src/ring-words.ts";
import { type Routine, openRoutines } from "../src/routines.ts";

const MINUTE = 60_000;
const mumma: Routine = { id: "00000000-0000-4000-8000-000000000001", language: "Hinglish", title: "Mumma ko call", details: "Diwali ke baare mein", when: "2999-01-01T20:00:00", said: "", from: "laptop", isOnce: true, reminder: { person: "Mumma", isExact: false } };
const water: Routine = { ...mumma, id: "00000000-0000-4000-8000-000000000002", title: "Paani peena", reminder: { person: "", isExact: false } };

function setUp() {
  let time = 0;
  const log: string[] = [];
  const ringer = createRinger({
    now: () => time, ask: (ring) => log.push(`ask ${ring.title} ${ring.mood}`), quiet: () => {}, numberOf: () => "+919200700000", write: async () => "Kaisi ho?",
    handOver: ({ title }) => log.push(`do ${title}`), leave: ({ title }) => log.push(`leave ${title}`), settle: (id) => log.push(`settle ${id.at(-1)}`), onDone: ({ title }) => log.push(`done ${title}`), onChange: () => {},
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
