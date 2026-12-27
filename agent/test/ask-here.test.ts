import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import { askHere } from "../src/ask-here.ts";
import { markToAsk } from "../src/circle.ts";

const mark = markToAsk({ number: null, question: "How old is papa?", language: "English" });
const EVERY_MS = 10;
/** A page that gives these answers, one for each look. */
function pageWith(answers: readonly (string | null | Error)[]) {
  let calls: readonly string[] = [];
  let left = answers;
  return {
    calls: () => calls,
    ask: async () => { calls = [...calls, "ask"]; const [next = null, ...rest] = left; left = rest; if (next instanceof Error) throw next; return next; },
    circle: async () => { calls = [...calls, "gone"]; return "clear" as const; },
    comeForward: async () => { calls = [...calls, "front"]; },
  };
}

test("the page comes forward once, and the answer given there is taken, also after the page was gone for a moment", async () => {
  const page = pageWith([null, new Error("between two pages"), "58"]);
  const here = askHere(page, mark, EVERY_MS);
  assert.equal(await here.said, "58");
  await here.leave();
  assert.deepEqual(page.calls(), ["front", "ask", "ask", "ask", "gone"]);
});

test("a question that is answered at once never shows up on the page", async () => {
  const page = pageWith([]);
  await askHere(page, mark, EVERY_MS).leave();
  await wait(EVERY_MS * 4);
  assert.deepEqual(page.calls(), []);
});

test("an answer from the phone takes the field away from the page for good", async () => {
  const page = pageWith([]);
  const here = askHere(page, mark, EVERY_MS);
  await wait(EVERY_MS * 4);
  await here.leave();
  const after = page.calls().length;
  await wait(EVERY_MS * 4);
  assert.equal(page.calls().at(-1), "gone");
  assert.equal(page.calls().length, after);
});

test("no choice is cut off, and each one keeps its own line", () => {
  const choices = Array.from({ length: 3 }, (_, at) => `${at + 1}. Night Mail,   ${20 + at} January, waiting list ${at + 5}`);
  const question = `3A on 20 January is full on every train that leaves in the evening.\n${choices.join("\n")}\n\nWhich one?`;
  const { words } = markToAsk({ number: null, question, language: "English" });
  assert.deepEqual(words.other.split("\n").slice(1), ["1. Night Mail, 20 January, waiting list 5", "2. Night Mail, 21 January, waiting list 6", "3. Night Mail, 22 January, waiting list 7", "Which one?"]);
});
