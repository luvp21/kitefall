import assert from "node:assert/strict";
import { test } from "node:test";
import type { Lift } from "../src/lift.ts";
import { type Button, type Incoming, PAGE, type Page } from "../src/line.ts";
import { createApp } from "../src/phone-app/app.ts";
import { createFollower } from "../src/phone-app/follow.ts";
import { jobPage, jobsPage } from "../src/phone-app/job-pages.ts";
import type { Office } from "../src/phone-app/office.ts";
import { questionTag, readTime } from "../src/phone-app/words.ts";
import { createPhone } from "../src/phone.ts";
import type { Tandem } from "../src/tandem.ts";
import { type Task, createTasks } from "../src/tasks.ts";

const nextTurn = () => new Promise((done) => setTimeout(done, 5));
const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 200 && !isTrue(); tries++) await nextTurn(); assert.ok(isTrue()); };
const says = (page: Page) => page.rows.flat().map(({ say }) => say);
const button = (page: Page, label: RegExp): Button => { const found = page.rows.flat().find((item) => label.test(item.label)); assert.ok(found, `no button ${label} in ${says(page).join(", ")}`); return found; };

/** A chat that remembers every message as it looks now, and a laptop behind it. */
function setUp({ work = async () => ({ isDone: true, summary: "Ready", details: "", files: ["Made/Letter.pdf"] }), shot = null as Buffer | null } = {} as { work?: any; shot?: Buffer | null }) {
  const messages: Page[] = [];
  const pictures: string[] = [];
  const said: string[] = [];
  const did: string[] = [];
  const sent: string[] = [];
  let settings = { isInMyChrome: false, isVoiceOn: true, checkInAt: "19:00", weekGoal: 0, treat: "", isRemembering: true, writing: "" };
  let details = [{ label: "College", value: "Riverside College" }];
  let later: any[] = [{ id: "plan", title: "Call Mumma", next: Date.now() + 1000, isOnce: true, moment: null, reminder: null }];
  let lift: Lift | null = null;
  let tandem: Tandem | null = null;
  let picture = shot;
  const listeners: ((list: readonly Task[]) => void)[] = [];
  const tasks = createTasks(work, (list) => listeners.forEach((hear) => hear(list)));
  const show = (change: Partial<Lift>) => { lift = lift && { ...lift, ...change }; };
  const office: Office = {
    tasks, tell: (id, text) => { did.push(`tell ${text}`); return tasks.tell(id, text); }, openList: async () => true, saveNumber: async (number) => number.length >= 10,
    machine: async () => ({ phone: null, cpu: 12, memoryGb: 6, totalGb: 15, cores: 8, canRunCommands: true, isExtensionOld: false, system: "ubuntu" }),
    later: { list: () => later, remove: (id) => { later = later.filter((item) => item.id !== id); } },
    settings: { get: () => settings, set: async (update) => (settings = { ...settings, ...update } as typeof settings) },
    mine: { list: () => details, all: () => details, set: async (list) => (details = [...list]), add: async (item) => (details = [...details.filter(({ label }) => label !== item.label), item]) } as Office["mine"],
    learned: { list: async () => ({ ways: [{ id: "way", text: "Keep letters to one page", words: "", at: 1 }], knowHow: [] }), settle: async (_, isKept) => { did.push(`settle ${isKept}`); return true; }, forgetWay: async (id) => { did.push(`forget ${id}`); }, forgetKnowHow: async () => {}, introduce: async (text) => { did.push(`about ${text}`); return { facts: ["HOD: Dr. Mehta"], noted: [] }; } },
    lift: {
      get: () => lift, ask: () => {}, stop: () => { lift = null; }, start: (id) => { did.push(`lift ${id}`); }, answer: (text) => { did.push(`answer ${text}`); show({ mood: "thinking", heard: text }); },
      startOn: (goal) => { lift = { goal, language: "English", taskId: null, startedAt: 0, endedAt: null, moves: [{ text: "Open the file", say: "Open it.", minutes: 1 }, { text: "Write a line", say: "Write.", minutes: 2 }], at: 0, mood: "going", line: "Open it.", heard: "", restUntil: null }; },
      done: () => show({ at: (lift?.at ?? 0) + 1 }),
    },
    tandem: {
      get: () => tandem, again: () => {}, break: () => { tandem = tandem && { ...tandem, phase: "break" }; }, stop: () => { tandem = null; },
      start: async (text, minutes) => { did.push(`together ${minutes} ${text}`); tandem = { phase: "focus", minutes, startedAt: Date.now(), endsAt: Date.now() + minutes * 60_000, language: "English", yours: null }; const ids = tasks.add([{ title: text, details: "" }], { from: "phone" }); return { now: ids, later: [] }; },
    },
  };
  const board = {
    post: async (page: Page) => messages.push(page), change: async (message: number, page: Page) => { messages[message - 1] = page; },
    postPicture: async (data: Buffer, page: Page) => { pictures.push(String(data)); return messages.push(page); }, changePicture: async (message: number, data: Buffer, page: Page) => { pictures.push(String(data)); messages[message - 1] = page; },
  };
  const app = createApp({ board, office: () => office, say: async (text) => { said.push(text); }, shot: async () => picture, sendFiles: async (task) => { sent.push(...task.result?.files ?? []); }, isHinglish: () => false });
  const last = () => messages.at(-1)!;
  return { app, office, board, tasks, messages, pictures, said, did, sent, last, listeners, settings: () => settings, details: () => details, later: () => later, see: (data: string) => { picture = Buffer.from(data); } };
}

test("every page opens from the menu, and every button on it leads somewhere", async () => {
  const chat = setUp();
  chat.tasks.add([{ title: "Letter", details: "" }], { said: "write it" });
  await nextTurn();
  for (const name of ["menu", "help", "jobs", "left", "later", "together", "stuck", "sky", "you", "settings"]) {
    assert.equal(await chat.app.command(name, ""), true, name);
    for (const { label, say } of chat.last().rows.flat()) {
      assert.ok(label.length > 0 && Buffer.byteLength(`${PAGE}:${say}`) <= 64, `${say} is too long for a button`);
      const before = JSON.stringify([chat.messages, chat.said, chat.settings(), chat.later()]);
      await chat.app.press(say, chat.messages.length);
      assert.ok(JSON.stringify([chat.messages, chat.said, chat.settings(), chat.later()]) !== before, `${name} → ${say} did nothing`);
      await chat.app.command(name, "");
    }
  }
  assert.equal(await chat.app.command("nonsense", ""), false);
});

test("a job can be opened, sent, done again, and deleted only after a second yes", async () => {
  const chat = setUp();
  const [id] = chat.tasks.add([{ title: "Letter", details: "" }], { said: "write my letter" });
  await until(() => chat.tasks.list()[0].status === "done");
  await chat.app.command("jobs", "");
  await chat.app.press(button(chat.last(), /Letter/).say, 1);
  assert.equal(chat.messages.length, 1, "the page changes in place");
  assert.match(chat.last().text, /Letter\*\nDone.*\n\nReady/s);
  await chat.app.press(button(chat.last(), /1 file/).say, 1);
  assert.deepEqual(chat.sent, ["Made/Letter.pdf"]);
  await chat.app.press(button(chat.last(), /again/).say, 1);
  assert.equal(chat.tasks.list().length, 2);
  assert.equal(chat.tasks.list()[1].note.from, "phone", "so its result comes to the phone");
  await chat.app.press(`sure:${id}`, 1);
  assert.equal(chat.tasks.list().length, 2, "nothing is gone yet");
  await chat.app.press(button(chat.messages[0], /Delete it/).say, 1);
  assert.deepEqual(chat.tasks.list().map((task) => task.id === id), [false]);
  await chat.app.press(`job:${id}`, 1);
  assert.match(chat.messages[0].text, /not here any more/);
});

test("a yes on a page only counts for the question that was shown there", async () => {
  const answers: string[] = [];
  const chat = setUp({ work: async (_: Task, tools: any) => { for (const text of ["Send the first", "Send the second"]) answers.push(await tools.ask({ kind: "approve", text, detail: "To: a@example.com" })); return { isDone: true, summary: "", details: "", files: [] }; } });
  const [id] = chat.tasks.add([{ title: "Emails", details: "" }]);
  await until(() => chat.tasks.list()[0].status === "waiting");
  await chat.app.command("left", "");
  await chat.app.press(`job:${id}`, 1);
  assert.match(chat.last().text, /Send the first\?\n\nTo: a@example.com/, "what is approved is shown in full");
  const yes = button(chat.last(), /Yes/).say;
  await chat.app.press(yes, 1);
  await until(() => answers.length === 1 && chat.tasks.list()[0].status === "waiting");
  await chat.app.press(yes, 1);
  await nextTurn();
  assert.deepEqual(answers, ["yes"]);
  assert.match(chat.said.at(-1) ?? "", /closed/);
  assert.equal(chat.app.isFollowed(id), true, "its result now comes to the phone too");
});

test("words a page asked for go to that page, and only once", async () => {
  const chat = setUp({ work: () => new Promise(() => {}) });
  const [id] = chat.tasks.add([{ title: "Slides", details: "" }]);
  assert.equal(chat.app.waitsSince(), null);
  await chat.app.press(`tell:${id}`, undefined);
  assert.ok(chat.app.waitsSince());
  await chat.app.take("make it blue", []);
  assert.deepEqual(chat.did, ["tell make it blue"]);
  assert.equal(chat.app.waitsSince(), null);
  await chat.app.press("add");
  await chat.app.take("just words", []);
  assert.ok(chat.app.waitsSince(), "it asks again when it can't be read");
  await chat.app.take("City: Pune", []);
  assert.deepEqual(chat.details().map(({ value }) => value), ["Riverside College", "Pune"]);
  await chat.app.press("add");
  await chat.app.take("ATM PIN: 1234", []);
  assert.equal(chat.details().length, 2, "what is secret is never kept");
  await chat.app.press("time");
  await chat.app.take("8:30 pm", []);
  assert.equal(chat.settings().checkInAt, "20:30");
  await chat.app.press("time");
  await chat.app.press("nevermind");
  assert.equal(chat.app.waitsSince(), null);
});

test("working together and getting started run from the chat", async () => {
  const chat = setUp({ work: () => new Promise(() => {}) });
  await chat.app.command("together", "10 min my report and the bills");
  assert.deepEqual(chat.did, ["together 10 my report and the bills"]);
  assert.match(chat.last().text, /Working together\*\n10 minutes left of 10/);
  assert.match(chat.messages[0].text, /On it: 1 job going/);
  await chat.app.press("break", 2);
  assert.match(chat.last().text, /^\*Break/);
  await chat.app.command("together", "the rest");
  assert.equal(chat.did.at(-1), "together 25 the rest", "25 minutes unless they say something else");
  await chat.app.command("stuck", "my essay");
  assert.match(chat.last().text, /Move 1 of 2, about 1 min\n\n\*Open the file/);
  const did = button(chat.last(), /Did it/).say;
  await chat.app.press(did, chat.messages.length);
  await chat.app.press(did, chat.messages.length);
  assert.match(chat.last().text, /Move 2 of 2/, "pressing twice skips nothing");
  await chat.app.press("because:0", chat.messages.length);
  assert.equal(chat.did.at(-1), "answer It feels too big");
});

test("one message follows an order until it is over, and a picture follows the window", async () => {
  let finish = (_: unknown) => {};
  let report: any;
  const chat = setUp({ shot: Buffer.from("one"), work: (_: Task, tools: any) => { report = tools; return new Promise((done) => { finish = done; }); } });
  const follower = createFollower({ board: chat.board, tasks: chat.tasks.list, shot: async () => Buffer.from(picture) });
  let picture = "one";
  const [id] = chat.tasks.add([{ title: "Find a laptop", details: "" }], { from: "phone" });
  await follower.order([id]);
  report.step("web", "Reading a page");
  await follower.look();
  assert.match(chat.messages[0].text, /Reading a page/);
  assert.equal(follower.isOrder(1), true);
  await follower.watch(id);
  const before = chat.pictures.length;
  await follower.look();
  assert.equal(chat.pictures.length, before, "the same picture is not sent twice");
  picture = "two";
  await follower.look();
  assert.equal(chat.pictures.at(-1), "two");
  finish({ isDone: true, summary: "Found it", details: "", files: [] });
  await until(() => chat.tasks.list()[0].status === "done");
  await follower.look();
  assert.match(chat.messages[0].text, /All finished\*\n\n✅ \*Find a laptop\*\nFound it/);
  assert.equal(follower.isOrder(1), false);
  assert.equal(chat.messages[1].rows.flat().some(({ label }) => /Stop/.test(label)), false);
});

test("a message to Telegram starts a job, answers a page or opens one", async () => {
  const chat = setUp({ work: () => new Promise(() => {}) });
  const given: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string, more: Partial<Incoming> = {}): Incoming => ({ text, sentAt: Date.now(), voice: async () => null, files: async () => [], ...more });
  const phone = createPhone({
    isHolding: () => false, office: () => chat.office, tasks: () => chat.tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, board: chat.board, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { chat.said.push(text); } },
    give: async (text) => { given.push(text); if (text === "I'm stuck") { chat.office.lift.startOn("it"); return { now: [], later: [], isLift: true }; } chat.tasks.add([{ title: text, details: "" }], { from: "phone" }); return { now: [text], later: ["Call (Mon)"] }; },
    openFile: async () => null, attach: async () => { throw new Error("That file is too big"); },
  });
  assert.equal(phone.hasPages, true);
  phone.start();
  inbox = [write("Find a laptop")];
  await until(() => chat.messages.length === 1);
  assert.match(chat.messages[0].text, /Kept for later:\n• Call \(Mon\)\n\n\*On it: 1 job going/);
  const { id } = chat.tasks.list()[0];
  inbox = [write("jobs", { command: "jobs" }), write(`tell:${id}`, { about: PAGE, message: 2 }), write("under 50k")];
  await until(() => chat.did.length === 1);
  assert.deepEqual([given, chat.did], [["Find a laptop"], ["tell under 50k"]]);
  inbox = [write("I'm stuck")];
  await until(() => /Move 1 of 2/.test(chat.last().text));
  inbox = [write("", { files: async () => [{ name: "x.pdf", data: Buffer.from("x") }] })];
  await until(() => chat.said.some((text) => /couldn’t take that file. That file is too big/.test(text)));
  phone.stop();
});

test("long lists turn pages, and times are read the way people write them", () => {
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  tasks.add(Array.from({ length: 9 }, (_, index) => ({ title: `Job ${index}`, details: "" })));
  const first = jobsPage(tasks.list(), 0);
  assert.ok(says(first).includes("jobs:6"));
  assert.ok(says(jobsPage(tasks.list(), 6)).includes("jobs:0"));
  assert.equal(says(jobsPage(tasks.list(), 6)).some((say) => say === "jobs:12"), false);
  assert.ok(jobPage(tasks.list()[0], false).text.includes("Job 0"));
  assert.deepEqual(["7:30 pm", "19:30", "9 am", "12 am", "12:15 pm", "25:00", "9", "soon"].map(readTime), ["19:30", "19:30", "09:00", "00:00", "12:15", null, null, null]);
  assert.notEqual(questionTag({ kind: "approve", text: "Send it", detail: "to A" }), questionTag({ kind: "approve", text: "Send it", detail: "to B" }));
});

test("they can tell about themselves on the phone, and show how they write", async () => {
  const chat = setUp({});
  await chat.app.press("about", 1);
  await chat.app.take("My HOD is Dr. Mehta", []);
  assert.ok(chat.did.includes("about My HOD is Dr. Mehta"));
  assert.ok(chat.said.some((line: string) => line.includes("• HOD: Dr. Mehta")));
  await chat.app.press("writing", 1);
  await chat.app.take("Hi sir, quick one", []);
  assert.equal(chat.office.settings.get().writing, "Hi sir, quick one");
});
