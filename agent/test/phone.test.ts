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

test("on our server, the chat never says that a laptop does it", async () => {
  const sent: string[] = [];
  let inbox: Incoming[] = [{ text: "50k tak ka laptop dhundo", sentAt: Date.now(), voice: async () => null, files: async () => [] }];
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const phone = createPhone({
    isAway: true, isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    give: async () => ({ now: ["Find one"], later: [] }), openFile: async () => null, attach: async (name) => name,
  });
  phone.start();
  await new Promise((done) => setTimeout(done, 60));
  inbox = [{ text: "Find me a good laptop bag", sentAt: Date.now() - 10 * 60_000, voice: async () => null, files: async () => [] }];
  await new Promise((done) => setTimeout(done, 60));
  phone.stop();
  assert.match(sent.join("\n"), /main karta hoon/);
  assert.match(sent.join("\n"), /Sorry for the wait/);
  assert.doesNotMatch(sent.join("\n"), /laptop/i);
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

/** A chat in which every job asks what its title says. */
function openChat(kindOf: (title: string) => "approve" | "question" = () => "approve") {
  const sent: { text: string; extras?: Extras }[] = [];
  const answers: string[] = [];
  let inbox: Incoming[] = [];
  const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 200 && !isTrue(); tries++) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue(), sent.map(({ text }) => text).join("\n---\n")); };
  const tasks = createTasks(async ({ title }, tools) => {
    answers.push(`${title}: ${await tools.ask({ kind: kindOf(title), text: title })}`);
    return { isDone: true, summary: "Fine", details: "", files: [] };
  }, (list) => phone?.review(list));
  const phone: ReturnType<typeof createPhone> = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text, extras) => { sent.push({ text, extras }); } },
    openFile: async () => null, attach: async (name) => name, understand: async () => null, leavesOpen: async (_, text) => text.startsWith("Find"),
    give: async (text) => { tasks.add([{ title: text, details: "" }], { from: "phone" }); return { now: [text], later: [] }; },
  });
  phone.start();
  const write = (text: string, about?: string) => { inbox = [{ text, ...(about ? { about } : {}), sentAt: Date.now(), voice: async () => null, files: async () => [] }]; };
  const asked = (title: string) => sent.filter(({ text }) => text.includes(`*${title}*`) && /✋/.test(text));
  return { sent, answers, until, write, asked, stop: phone.stop };
}

test("a new request while a question is open is not held up, and both can be answered", async () => {
  const { sent, answers, until, write, asked, stop } = openChat();
  write("Go to the checkout");
  await until(() => asked("Go to the checkout").length === 1);
  write("Book the train");
  await until(() => asked("Book the train").length === 1);
  assert.match(asked("Go to the checkout")[1].text, /^This one still waits for you/);
  // A plain yes means the newest one, and the older one is shown again after it.
  write("yes");
  await until(() => asked("Go to the checkout").length === 3);
  assert.deepEqual(answers, ["Book the train: yes"]);
  write("no", asked("Go to the checkout")[0].extras?.choices?.about);
  await until(() => answers.length === 2);
  stop();
  assert.equal(answers[1], "Go to the checkout: no");
  assert.ok(!sent.some(({ text }) => /closed/.test(text)));
});

test("an older button still answers its own question while a newer one is open", async () => {
  const { answers, until, write, asked, stop } = openChat();
  write("Go to the checkout");
  await until(() => asked("Go to the checkout").length === 1);
  write("Book the train");
  await until(() => asked("Book the train").length === 1);
  write("yes", asked("Go to the checkout")[0].extras?.choices?.about);
  await until(() => answers.length === 1);
  stop();
  assert.deepEqual(answers, ["Go to the checkout: yes"]);
});

test("a question that takes any words doesn't swallow a new request", async () => {
  const { answers, until, write, asked, stop } = openChat(() => "question");
  write("Which city are you leaving from");
  await until(() => asked("Which city are you leaving from").length === 1);
  write("Find shoes under 2000");
  await until(() => asked("Find shoes under 2000").length === 1);
  assert.deepEqual(answers, []);
  write("size 9");
  await until(() => asked("Which city are you leaving from").length === 3);
  write("Surat");
  await until(() => answers.length === 2);
  stop();
  assert.deepEqual(answers, ["Find shoes under 2000: size 9", "Which city are you leaving from: Surat"]);
});

test("an answer that is remembered is said, with the other jobs it helped", async () => {
  const sent: string[] = [];
  const phone = createPhone({
    isHolding: () => false, tasks: () => createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {}), past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => [], send: async (text) => { sent.push(text); }, sendDocument: async () => {} },
    openFile: async () => null, give: async () => ({ now: [], later: [] }), attach: async (name) => name,
  });
  phone.remembered(["HOD: Dr. Mehta"], ["Bonafide email"]);
  phone.remembered(["Landlord: Mr Shah"], []);
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(sent, ["I’ll remember this about you:\n• HOD: Dr. Mehta\n\nThat was all I needed for this too: Bonafide email", "I’ll remember this about you:\n• Landlord: Mr Shah"]);
});

test("what only the user can do is said in one message, and thanks are no job", async () => {
  const sent: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string): Incoming => ({ text, sentAt: Date.now(), voice: async () => null, files: async () => [] });
  const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 200 && !isTrue(); tries++) await new Promise((done) => setTimeout(done, 5)); assert.ok(isTrue()); };
  const all = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const phone = createPhone({
    isHolding: () => false, tasks: () => all, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); }, sendDocument: async () => {} },
    openFile: async () => null, attach: async (name) => name,
    give: async (text) => (text === "ok thanks" ? { now: [], later: [], isChatter: true } : text === "wifi" ? { now: [], later: [], unclear: [{ id: "c", title: "wifi" }] } : { now: [], later: [], kept: [{ id: "a", title: "Go to the gym" }, { id: "b", title: "Submit DBMS", due: "2027-01-01" }] }),
  });
  phone.start();
  inbox = [write("gym, and dbms on friday")];
  await until(() => sent.length === 1);
  assert.match(sent[0], /^\*On your list\*\nOnly you can do these\.[^\n]*\n\n👉 Go to the gym\n👉 Submit DBMS \(last date 2027-01-01\)$/);
  inbox = [write("wifi")];
  await until(() => sent.length === 2);
  assert.match(sent[1], /^I’m not sure what to do with “wifi”, so I kept it on your list/);
  inbox = [write("ok thanks")];
  await until(() => sent.length === 3);
  assert.match(sent[2], /^Okay\./);
  phone.stop();
});

test("asking what is left gets the list, and starts no work", async () => {
  const sent: string[] = [];
  const given: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string): Incoming => ({ text, sentAt: Date.now(), voice: async () => null, files: async () => [] });
  const tasks = createTasks(async () => ({ isDone: true, summary: "Found", details: "", files: [], yourStep: { text: "Pay ₹1,240", minutes: 2, lastDate: null } }) as any, () => {});
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", answerRing: async () => null,
    line: { name: "Phone", pauseMs: 5, stop: () => {}, poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    give: async (text) => { given.push(text); return { now: [text], later: [] }; }, openFile: async () => null, attach: async (name) => name,
  });
  const until = async (count: number) => { for (let tries = 0; tries < 200 && sent.length < count; tries++) await new Promise((done) => setTimeout(done, 5)); assert.equal(sent.length, count, sent.join("\n")); };
  phone.start();
  inbox = [write("what's left today?")];
  await until(1);
  assert.equal(sent[0], "Nothing is left for you.");
  tasks.add([{ title: "Electricity bill", details: "" }]);
  await new Promise((done) => setTimeout(done, 30));
  inbox = [write("aaj kya baaki hai"), write("What’s still left for me?")];
  await until(3);
  assert.match(sent[1], /1\. \*Electricity bill\*\n.*Pay ₹1,240/s);
  assert.match(sent[2], /1\. \*Electricity bill\*/);
  assert.deepEqual(given, []);
  inbox = [write("what is left of my scholarship form? finish it")];
  await until(4);
  assert.equal(given.length, 1, "more than the question is work");
  phone.stop();
});
