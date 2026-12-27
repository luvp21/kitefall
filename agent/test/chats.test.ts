import assert from "node:assert/strict";
import { test } from "node:test";
import { createChats } from "../src/chats.ts";
import type { Incoming } from "../src/line.ts";
import { createPhone } from "../src/phone.ts";
import { type Source, type Tasks, createTasks } from "../src/tasks.ts";

const until = async (isSo: () => boolean) => { for (let tries = 0; tries < 400 && !isSo(); tries++) await new Promise((done) => setTimeout(done, 5)); assert.ok(isSo()); };

/** Telegram and WhatsApp of one person. */
function twoChats(work: Parameters<typeof createTasks>[0]) {
  const sent: Record<string, string[]> = { Telegram: [], WhatsApp: [] };
  const inbox: Record<string, Incoming[]> = { Telegram: [], WhatsApp: [] };
  const tasks: Tasks = createTasks(work, (list) => chats.review(list));
  const open = (name: string, from: Source) => ({ from, phone: createPhone({
    from, isInUse: () => chats.inUse()?.name === name, isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", openFile: async () => null, attach: async (file) => file, answerRing: async () => null,
    line: { name, pauseMs: 5, stop: () => {}, poll: async () => inbox[name].splice(0), send: async (text) => { sent[name].push(text); } },
    give: async (text) => { tasks.add([{ title: text, details: "" }], { from }); return { now: [text], later: [] }; },
  }) });
  const chats: ReturnType<typeof createChats> = createChats([open("Telegram", "phone"), open("WhatsApp", "whatsapp")]);
  const write = (name: string, text: string) => inbox[name].push({ text, sentAt: Date.now(), voice: async () => null, files: async () => [] });
  return { sent, write, chats, tasks };
}

test("each chat gets the questions and results of its own jobs only", async () => {
  const { sent, write, chats } = twoChats(async (task, report) => ({ isDone: true, summary: `${task.title}: ${await report.ask({ kind: "approve", text: `Send ${task.title}` })}`, details: "", files: [] }));
  chats.start();
  write("Telegram", "the letter");
  write("WhatsApp", "the bill");
  await until(() => sent.Telegram.some((text) => /Send the letter/.test(text)) && sent.WhatsApp.some((text) => /Send the bill/.test(text)));
  await new Promise((done) => setTimeout(done, 20));
  write("WhatsApp", "yes");
  await until(() => sent.WhatsApp.some((text) => /the bill: yes/.test(text)));
  assert.ok(!sent.Telegram.some((text) => /the letter: /.test(text)), "a yes in one chat says nothing about the other");
  write("Telegram", "no");
  await until(() => sent.Telegram.some((text) => /the letter: no/.test(text)));
  chats.stop();
  assert.ok(!sent.Telegram.some((text) => /bill/.test(text)));
  assert.ok(!sent.WhatsApp.some((text) => /letter/.test(text)));
});

test("a reminder goes to the chat they used last, and to the main one before that", async () => {
  const { write, chats } = twoChats(async () => ({ isDone: true, summary: "", details: "", files: [] }));
  assert.equal(chats.names, "Telegram and WhatsApp");
  assert.equal(chats.inUse()?.name, "Telegram");
  chats.start();
  write("WhatsApp", "a job");
  await until(() => chats.inUse()?.name === "WhatsApp");
  assert.equal(chats.of("phone")?.name, "Telegram", "but its own jobs stay where they were sent");
  chats.stop();
  assert.equal(createChats([]).inUse(), undefined);
  assert.equal(createChats([]).names, null);
});

test("in a chat without a page of its own, a long result is its main point, and more brings the rest", async () => {
  const details = "One line about each part of it. ".repeat(12).trim();
  const { sent, write, chats } = twoChats(async ({ title }) => ({ isDone: true, summary: `${title} is ready.`, details: title === "short one" ? "Just this." : details, files: [] }));
  chats.start();
  write("WhatsApp", "short one");
  await until(() => sent.WhatsApp.some((text) => /short one is ready\.\n\nJust this\.$/.test(text)));
  write("WhatsApp", "long one");
  await until(() => sent.WhatsApp.some((text) => /long one is ready\.\n\nSend \*more\* for the details\.$/.test(text)));
  write("WhatsApp", "More!");
  await until(() => sent.WhatsApp.includes(details));
  chats.stop();
});
