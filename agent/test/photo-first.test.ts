import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isWordless, withFiles } from "../src/attached.ts";
import { type Look, createReader } from "../src/first-look.ts";
import type { Choices, Incoming } from "../src/line.ts";
import { createPhone } from "../src/phone.ts";
import { type Waiting, openWaiting } from "../src/photo-first.ts";
import { createTasks } from "../src/tasks.ts";

const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 300 && !isTrue(); tries += 1) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue()); };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Job = { text: string; files: readonly string[]; isSpoken: boolean; own?: string };
const isErrand = (text: string) => /train|remind/i.test(text);

function setUp({ photoAgainMs = [5000], waiting }: { photoAgainMs?: number[]; waiting?: Waiting } = {}) {
  const jobs: Job[] = [], sent: string[] = [], settled: string[] = [], buttons: Choices[] = [];
  let inbox: Incoming[] = [];
  const message = (name: string, more: Partial<Incoming>): Incoming => ({ text: "", sentAt: Date.now(), voice: async () => null, files: async () => [], settled: async () => { settled.push(name); }, ...more });
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "check if this is paid", answerRing: async () => null, openFile: async () => null,
    photoAgainMs, waiting, isForPhoto: async (text) => !isErrand(text), leavesOpen: async (_, text) => /photo|paid/.test(text),
    line: { name: "Phone", pauseMs: 2, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text, extras) => { sent.push(text); if (extras?.choices) buttons.push(extras.choices); } },
    attach: async (name) => `Attached/${name}`, give: async (text, isSpoken, files, _, own) => { jobs.push({ text, files, isSpoken, own }); return { now: [text], later: [] }; },
  });
  const tasks = createTasks(async (task, report) => { if (task.title === "Asks") await report.ask({ kind: "question", text: "Which college is it?" }); return { isDone: true, summary: "", details: "", files: [] }; }, () => {});
  const photo = (name = "Bill.jpg", more: Partial<Incoming> = {}) => message(name, { hasFiles: true, files: async () => [{ name, data: Buffer.from("x") }], ...more });
  return { phone, tasks, jobs, sent, settled, buttons, photo, say: (...all: Incoming[]) => { inbox = [...inbox, ...all]; }, words: (text: string, more: Partial<Incoming> = {}) => message(text, { text, ...more }) };
}

test("a photo and the words after it are one job, also when the words are spoken", async () => {
  const { phone, jobs, sent, settled, photo, say, words } = setUp();
  phone.start();
  say(photo());
  await until(() => sent.some((text) => /What should I do with it\?/.test(text)));
  assert.equal(jobs.length, 0, "nothing starts yet");
  say(words("", { voice: async () => ({ audio: Buffer.from("x"), type: "audio/ogg" }) }));
  await until(() => jobs.length === 1);
  assert.deepEqual(jobs[0], { text: withFiles("check if this is paid", ["Attached/Bill.jpg"]), files: ["Attached/Bill.jpg"], isSpoken: true, own: "check if this is paid" });
  await until(() => settled.length === 2);
  phone.stop();
  assert.ok(sent.some((text) => text.startsWith("🎙️ “check if this is paid”")), "only what they said is repeated");
});

test("nothing ever starts without an answer: it asks again a few times and then waits in silence", async () => {
  const { phone, jobs, sent, photo, say, words } = setUp({ photoAgainMs: [30, 30] });
  phone.start();
  say(photo());
  await pause(250);
  const asked = () => sent.filter((text) => /What should I do with/.test(text));
  assert.equal(asked().length, 3, "once at first, and twice more");
  assert.match(asked()[2], /the photo you sent\? I haven’t started anything yet/);
  assert.equal(jobs.length, 0);
  say(words("check if this is paid"));
  await until(() => jobs.length === 1);
  await pause(80);
  phone.stop();
  assert.equal(asked().length, 3, "it is answered now");
});

test("two photos wait together, and the words are for both", async () => {
  const { phone, jobs, sent, photo, say, words } = setUp();
  phone.start();
  say(photo("Front.jpg"), photo("Back.jpg"));
  await until(() => sent.some((text) => /that makes 2 photos. What should I do with them/.test(text)));
  say(words("fill this in"));
  await until(() => jobs.length === 1);
  phone.stop();
  assert.deepEqual(jobs[0].files, ["Attached/Front.jpg", "Attached/Back.jpg"]);
});

test("other work goes on by itself, and the photo keeps waiting for its own words", async () => {
  const { phone, jobs, photo, say, words } = setUp();
  phone.start();
  say(photo(), words("find a train to Surat"));
  await until(() => jobs.length === 1);
  assert.deepEqual([jobs[0].text, jobs[0].files], ["find a train to Surat", []]);
  say(words("check if this is paid"));
  await until(() => jobs.length === 2);
  phone.stop();
  assert.deepEqual(jobs[1].files, ["Attached/Bill.jpg"]);
});

test("the buttons under the question decide too, and an old one does nothing", async () => {
  const { phone, jobs, sent, buttons, photo, say, words } = setUp();
  phone.start();
  say(photo());
  await until(() => buttons.length === 1);
  say(words("leave", { about: buttons[0].about }));
  await until(() => sent.some((text) => /leaving it/.test(text)));
  say(photo("Two.jpg"));
  await until(() => buttons.length === 2);
  say(words("see", { about: buttons[0].about }));
  await until(() => sent.some((text) => /question is closed/.test(text)));
  assert.equal(jobs.length, 0);
  say(words("see", { about: buttons[1].about }));
  await until(() => jobs.length === 1);
  phone.stop();
  assert.ok(isWordless(jobs[0].text));
  assert.deepEqual(jobs[0].files, ["Attached/Two.jpg"]);
});

test("status names the photo that waits, and no, cancel or nothing drops it", async () => {
  for (const drop of ["cancel", "no", "kuch nahi"]) {
    const { phone, jobs, sent, photo, say, words } = setUp();
    phone.start();
    say(photo(), words("status"));
    await until(() => sent.some((text) => /I haven’t started anything yet/.test(text)));
    say(words(drop));
    await until(() => sent.some((text) => /leaving it|rehne dete hain/.test(text)));
    say(words("check if this is paid"));
    await until(() => jobs.length === 1);
    phone.stop();
    assert.deepEqual(jobs[0].files, [], drop);
  }
});

test("an answer to a job's newer question is not taken for words about the photo", async () => {
  const { phone, tasks, jobs, sent, photo, say, words } = setUp();
  phone.start();
  say(photo());
  await until(() => sent.length === 1);
  await pause(5);
  const [id] = tasks.add([{ title: "Asks", details: "" }], { said: "", from: "phone" });
  await until(() => { phone.review(tasks.list()); return sent.some((text) => /Which college/.test(text)); });
  say(words("Sunrise College"));
  await until(() => tasks.list().find((task) => task.id === id)?.status === "done");
  assert.equal(jobs.length, 0);
  say(words("check if this is paid"));
  await until(() => jobs.length === 1);
  phone.stop();
  assert.deepEqual(jobs[0].files, ["Attached/Bill.jpg"]);
});

test("after the laptop was off, a photo without words is asked about and not worked on", async () => {
  const night = Date.now() - 8 * 3_600_000;
  const { phone, jobs, sent, settled, photo, say, words } = setUp();
  phone.start();
  say(photo("Bill.jpg", { sentAt: night }), words("check if this is paid", { sentAt: night + 200_000 }), photo("Form.jpg", { sentAt: night + 600_000 }), words("find a train to Surat", { sentAt: night + 900_000 }));
  await until(() => settled.length === 4);
  await until(() => /What should I do with the photo you sent/.test(sent.at(-1) ?? ""));
  phone.stop();
  assert.deepEqual(jobs.map(({ text, files }) => [text.split("\n")[0], files]), [["check if this is paid", ["Attached/Bill.jpg"]], ["find a train to Surat", []]]);
});

test("a photo that waits is still there after a restart", async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-waiting-"));
  const file = join(folder, "waiting.json");
  const first = setUp({ waiting: openWaiting(file) });
  first.phone.start();
  first.say(first.photo());
  await until(() => first.settled.length === 1);
  await pause(20);
  first.phone.stop();
  const second = setUp({ waiting: openWaiting(file), photoAgainMs: [30] });
  second.phone.start();
  await until(() => second.sent.some((text) => /the photo you sent/.test(text)));
  second.say(second.words("check if this is paid"));
  await until(() => second.jobs.length === 1);
  await pause(20);
  second.phone.stop();
  assert.deepEqual(second.jobs[0].files, ["Attached/Bill.jpg"]);
  assert.deepEqual(await openWaiting(file).load(), []);
  await rm(folder, { recursive: true });
});

test("a file is read once, from the moment it comes", async () => {
  let reads = 0;
  const reader = createReader("folder", async (_folder, path): Promise<Look> => { reads += 1; await pause(20); return { path, text: "Total 2,100", file: null }; });
  reader.begin("Attached/Bill.jpg");
  reader.begin("Attached/notes.txt");
  assert.equal(reads, 1, "text needs no reading ahead");
  assert.equal(await reader.peek(["Attached/Bill.jpg", "Attached/notes.txt"]), "Total 2,100");
  assert.deepEqual((await reader.look(["Attached/Bill.jpg"])).map(({ text }) => text), ["Total 2,100"]);
  assert.equal(reads, 1);
  await reader.look(["Attached/Bill.jpg"]);
  assert.equal(reads, 2, "a file may have changed since");
});
