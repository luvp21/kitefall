import assert from "node:assert/strict";
import { test } from "node:test";
import { isWordless, withFiles } from "../src/attached.ts";
import { type Look, createReader } from "../src/first-look.ts";
import type { Incoming } from "../src/line.ts";
import { createPhone } from "../src/phone.ts";
import { photoBefore } from "../src/photo-first.ts";
import { createTasks } from "../src/tasks.ts";

const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 300 && !isTrue(); tries += 1) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue()); };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Job = { text: string; files: readonly string[]; isSpoken: boolean; own?: string };

function setUp({ photoWaitsMs = 60, awakeSince }: { photoWaitsMs?: number; awakeSince?: () => number } = {}) {
  const jobs: Job[] = [], sent: string[] = [], settled: string[] = [];
  let inbox: Incoming[] = [];
  const message = (name: string, more: Partial<Incoming>): Incoming => ({ text: "", sentAt: Date.now(), voice: async () => null, files: async () => [], settled: async () => { settled.push(name); }, ...more });
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "check if this is paid", answerRing: async () => null, openFile: async () => null, photoWaitsMs,
    line: { name: "Phone", pauseMs: 2, stop: () => {}, ...(awakeSince ? { awakeSince } : {}), poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    attach: async (name) => `Attached/${name}`, give: async (text, isSpoken, files, _, own) => { jobs.push({ text, files, isSpoken, own }); return { now: [text], later: [] }; },
  });
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const photo = (name = "Bill.jpg", more: Partial<Incoming> = {}) => message(name, { hasFiles: true, files: async () => [{ name, data: Buffer.from("x") }], ...more });
  return { phone, jobs, sent, settled, photo, say: (...all: Incoming[]) => { inbox = [...inbox, ...all]; }, words: (text: string, more: Partial<Incoming> = {}) => message(text, { text, ...more }) };
}

test("a photo and the words after it are one job, also when the words are spoken", async () => {
  const { phone, jobs, sent, settled, photo, say, words } = setUp();
  phone.start();
  say(photo());
  await until(() => sent.some((text) => /Tell me what to do with it/.test(text)));
  assert.deepEqual([jobs.length, settled.length], [0, 0], "nothing starts yet, and the photo is not dealt with");
  say(words("", { voice: async () => ({ audio: Buffer.from("x"), type: "audio/ogg" }) }));
  await until(() => jobs.length === 1);
  assert.deepEqual(jobs[0], { text: withFiles("check if this is paid", ["Attached/Bill.jpg"]), files: ["Attached/Bill.jpg"], isSpoken: true, own: "check if this is paid" });
  await pause(120);
  phone.stop();
  assert.equal(jobs.length, 1, "the photo doesn't start a second job later");
  assert.equal(settled.length, 2);
  assert.ok(sent.some((text) => text.startsWith("🎙️ “check if this is paid”")), "only what they said is repeated");
});

test("without words the photo starts by itself, and a second photo doesn't wait for the first", async () => {
  const { phone, jobs, settled, photo, say } = setUp();
  phone.start();
  say(photo("One.jpg"), photo("Two.jpg"));
  await until(() => jobs.length === 2);
  phone.stop();
  assert.deepEqual(jobs.map(({ files }) => files), [["Attached/One.jpg"], ["Attached/Two.jpg"]]);
  assert.ok(jobs.every(({ text }) => isWordless(text)));
  assert.deepEqual(settled, ["One.jpg", "Two.jpg"]);
});

test("asking how things are leaves the photo waiting, and cancel drops it", async () => {
  const { phone, jobs, settled, photo, say, words } = setUp({ photoWaitsMs: 400 });
  phone.start();
  say(photo(), words("status"));
  await until(() => settled.includes("status"));
  assert.equal(settled.includes("Bill.jpg"), false);
  say(words("cancel"));
  await until(() => settled.includes("cancel"));
  await pause(450);
  phone.stop();
  assert.equal(jobs.length, 0);
  assert.ok(settled.includes("Bill.jpg"), "it never comes back");
});

test("what was sent while the laptop was off is put together by its times", async () => {
  const night = Date.now() - 8 * 3_600_000;
  const { phone, jobs, settled, photo, say, words } = setUp();
  phone.start();
  say(photo("Bill.jpg", { sentAt: night }), words("check if this is paid", { sentAt: night + 20_000 }), photo("Form.jpg", { sentAt: night + 600_000 }), words("find a train to Surat", { sentAt: night + 900_000 }));
  await until(() => settled.length === 4);
  phone.stop();
  assert.deepEqual(jobs.map(({ text, files }) => [text.split("\n")[0], files]), [["check if this is paid", ["Attached/Bill.jpg"]], [withFiles("", ["x"]).split("\n")[0], ["Attached/Form.jpg"]], ["find a train to Surat", []]]);
});

test("only words that come soon after a photo belong to it", () => {
  const { photo, words } = setUp();
  const at = (sentAt: number) => ({ sentAt });
  assert.ok(photoBefore([photo("a", at(0)), words("b", at(60_000))], 1));
  assert.equal(photoBefore([photo("a", at(0)), words("b", at(200_000))], 1), null);
  assert.equal(photoBefore([photo("a", { ...at(0), text: "pay this" }), words("b", at(1000))], 1), null, "it had words of its own");
  assert.equal(photoBefore([photo("a", at(0)), photo("b", at(1000))], 1), null);
});

test("a file is read once, from the moment it comes", async () => {
  let reads = 0;
  const reader = createReader("folder", async (_folder, path): Promise<Look> => { reads += 1; await pause(20); return { path, text: "Total 2,100", file: null }; });
  reader.begin("Attached/Bill.jpg");
  reader.begin("Attached/notes.txt");
  assert.equal(reads, 1, "text needs no reading ahead");
  assert.deepEqual((await reader.look(["Attached/Bill.jpg"])).map(({ text }) => text), ["Total 2,100"]);
  assert.equal(reads, 1);
  await reader.look(["Attached/Bill.jpg"]);
  assert.equal(reads, 2, "a file may have changed since");
});
