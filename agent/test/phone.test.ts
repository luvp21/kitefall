import assert from "node:assert/strict";
import { test } from "node:test";
import type { Extras, Incoming } from "../src/line.ts";
import { createPhone } from "../src/phone.ts";
import type { Ring } from "../src/ring.ts";
import { createTasks } from "../src/tasks.ts";

const ring: Ring = { language: "English", id: "r", title: "Mumma ko call", details: "", person: "Mumma", at: Date.now(), mood: "asking", isListening: false, number: null, message: "", round: 0, moment: null, step: null, moves: [], putOffDays: 0 };

test("a WhatsApp reply answers the reminder that is open, and anything else is a job", async () => {
  const sent: string[] = [];
  const given: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string, sentAt = Date.now()): Incoming => ({ text, sentAt, voice: async () => null, files: async () => [] });
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "",
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    give: async (text) => { given.push(text); return { now: [text], later: [] }; },
    openFile: async () => null, attach: async (name) => `Attached/${name}`, answerRing: async (text) => { if (text !== "call") return null; phone.unring(); return "number"; },
  });
  phone.ring(ring);
  assert.match(sent[0], /Call Mumma now, or send a message instead\?\*\n.*\*message\*/);
  inbox = [write("call", Date.now() - 60_000), write("50k tak ka laptop dhundo"), write("call"), write("call")];
  phone.start();
  await new Promise((done) => setTimeout(done, 100));
  phone.stop();
  // Sent before the question, about something else, the answer, and one more after it was answered.
  assert.deepEqual(given, ["call", "50k tak ka laptop dhundo", "call"]);
  assert.equal(sent.filter((text) => text === "number").length, 1);
  assert.match(sent.join("\n"), /Okay, the laptop is on it/);
  assert.match(sent.join("\n"), /Theek hai, laptop sambhal lega/, "a Hinglish message gets a Hinglish reply");
});

test("a photo from the phone becomes a job, with or without words", async () => {
  const given: [string, readonly string[]][] = [];
  const photo = (text: string): Incoming => ({ text, sentAt: Date.now(), voice: async () => null, files: async () => [{ name: "Photo.jpg", data: Buffer.from("x") }] });
  let inbox = [photo("yes"), photo("")];
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async () => {} },
    give: async (text, _, files) => { given.push([text, files]); return { now: [text], later: [] }; }, openFile: async () => null, attach: async (name) => `Attached/${name}`,
  });
  phone.start();
  await new Promise((done) => setTimeout(done, 100));
  phone.stop();
  assert.deepEqual(given.map(([, files]) => files), [["Attached/Photo.jpg"], ["Attached/Photo.jpg"]]);
  assert.match(given[0][0], /^yes\n.*Attached\/Photo\.jpg$/);
  assert.match(given[1][0], /^Read this/);
});

test("a button only answers the question it was under, and made files are sent along", async () => {
  const sent: { text: string; extras?: Extras }[] = [];
  const documents: string[] = [];
  const answers: string[] = [];
  let inbox: Incoming[] = [];
  const press = (text: string, about = ""): Incoming => ({ text, about, sentAt: Date.now(), voice: async () => null, files: async () => [] });
  const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 200 && !isTrue(); tries++) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue()); };
  const tasks = createTasks(async (_task, tools: any) => {
    for (const text of ["Send the first email", "Send the second email"]) answers.push(String(await tools.ask({ kind: "approve", text, detail: "" })));
    return { isDone: true, summary: "Sent", details: "", files: ["Made/Letter.pdf", "../secret"] };
  }, (list) => phone?.review(list));
  const phone: ReturnType<typeof createPhone> = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text, extras) => { sent.push({ text, extras }); }, sendDocument: async (name) => { documents.push(name); } },
    openFile: async (file) => (file.startsWith("Made/") ? Buffer.from("x") : null),
    give: async () => ({ now: [], later: [] }), attach: async (name) => name,
  });
  phone.start();
  tasks.add([{ title: "Emails", details: "" }], { from: "phone" } as any);
  const questions = () => sent.filter(({ extras }) => extras?.choices);
  await until(() => questions().length === 1);
  const first = questions()[0].extras?.choices;
  assert.deepEqual(first?.list.map(({ say }) => say), ["yes", "no"]);
  inbox = [press("yes", first?.about)];
  await until(() => questions().length === 2);
  // The first button again, while the second question is open.
  inbox = [press("yes", first?.about)];
  await until(() => sent.some(({ text }) => /closed/.test(text)));
  assert.equal(answers.length, 1, "the old button said nothing to the new question");
  inbox = [press("no", questions()[1].extras?.choices?.about)];
  await until(() => documents.length === 1);
  phone.stop();
  assert.equal(answers.length, 2);
  assert.notEqual(answers[0], answers[1]);
  assert.deepEqual(documents, ["Letter.pdf"]);
});

test("a yes in the user's own words answers the question, and a new request doesn't", async () => {
  const sent: string[] = [];
  const given: string[] = [];
  const answers: string[] = [];
  const understood: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string): Incoming => ({ text, sentAt: Date.now(), voice: async () => null, files: async () => [] });
  const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 200 && !isTrue(); tries++) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue()); };
  const tasks = createTasks(async (_task, tools: any) => {
    answers.push(String(await tools.ask({ kind: "approve", text: "Send it to Meena", detail: "" })));
    return { isDone: true, summary: "Sent", details: "", files: [] };
  }, (list) => phone?.review(list));
  const phone: ReturnType<typeof createPhone> = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    openFile: async () => null, give: async (text) => { given.push(text); return { now: [text], later: [] } as any; }, attach: async (name) => name,
    understand: async (question, reply) => { understood.push(`${question}: ${reply}`); return reply === "theek hai bhej do" ? "yes" : null; },
  });
  phone.start();
  tasks.add([{ title: "Email", details: "" }], { from: "phone" } as any);
  await until(() => sent.some((text) => /Send it to Meena/.test(text)));
  inbox = [write("find me a laptop")];
  await until(() => given.length === 1);
  assert.equal(answers.length, 0);
  inbox = [write("theek hai bhej do")];
  await until(() => answers.length === 1);
  phone.stop();
  assert.deepEqual([answers, given, understood.length], [["yes"], ["find me a laptop"], 2]);
});
