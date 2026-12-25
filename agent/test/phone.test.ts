import assert from "node:assert/strict";
import { test } from "node:test";
import { createPhone } from "../src/phone.ts";
import type { Ring } from "../src/ring.ts";
import { createTasks } from "../src/tasks.ts";
import type { Incoming } from "../src/twilio.ts";

const ring: Ring = { id: "r", title: "Mumma ko call", details: "", person: "Mumma", at: Date.now(), mood: "asking", isListening: false, number: null, message: "", round: 0 };

test("a WhatsApp reply answers the reminder that is open, and anything else is a job", async () => {
  const sent: string[] = [];
  const given: string[] = [];
  let inbox: Incoming[] = [];
  const write = (text: string, sentAt = Date.now()): Incoming => ({ text, sentAt, voice: async () => null });
  const tasks = createTasks(async () => ({ isDone: true, summary: "", details: "", files: [] }), () => {});
  const phone = createPhone({
    isHolding: () => false, tasks: () => tasks, past: [], shot: async () => null, listen: async () => "", share: { put: () => null, stop: () => {} },
    line: { poll: async () => { const now = inbox; inbox = []; return now; }, send: async (text) => { sent.push(text); } },
    give: async (text) => { given.push(text); return [text]; },
    answerRing: async (text) => { if (text !== "call") return null; phone.unring(); return "number"; },
  });
  phone.ring(ring);
  assert.match(sent[0], /Mumma ko abhi call karein .*\n.*\*message\*/);
  inbox = [write("call", Date.now() - 60_000), write("laptop dhundo"), write("call"), write("call")];
  phone.start();
  await new Promise((done) => setTimeout(done, 100));
  phone.stop();
  // Sent before the question, about something else, the answer, and one more after it was answered.
  assert.deepEqual(given, ["call", "laptop dhundo", "call"]);
  assert.equal(sent.filter((text) => text === "number").length, 1);
});
