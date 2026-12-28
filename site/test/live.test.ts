import { expect, test } from "vitest";
import { type Job, blocksOf, clock, labelOf, minutesUntil } from "../src/components/live/visit";

const job = (over: Partial<Job>): Job => ({ id: "a", title: "Find a train", status: "done", isFromPhone: false, steps: [], startedAt: 0, endedAt: 1, isChecked: true, question: null, result: { isDone: true, summary: "", details: "", files: [], left: null }, ...over });

test("a job with a step left for the visitor is never called done", () => {
  expect(labelOf(job({}))).toBe("Done");
  expect(labelOf(job({ result: { isDone: true, summary: "", details: "", files: [], left: { text: "Book it", kind: "book" } } }))).toBe("One step is yours");
  expect(labelOf(job({ status: "waiting" }))).toBe("Waiting for you");
});

test("links in an answer show only their website, and nothing else becomes one", () => {
  const [first, second, third] = blocksOf("- See https://www.erail.in/train/1.\n\n**Fare** 855\njavascript:alert(1) <img src=x>");
  expect(first).toEqual({ isItem: true, pieces: [{ text: "See " }, { text: "erail.in", href: "https://www.erail.in/train/1" }, { text: "." }] });
  expect(second).toEqual({ isItem: false, pieces: [{ text: "Fare 855" }] });
  expect(third.pieces).toEqual([{ text: "javascript:alert(1) <img src=x>" }]);
});

test("times read like a clock, and a visit never has zero minutes left", () => {
  expect([clock(131_000), clock(-5), minutesUntil(1000, 5000), minutesUntil(90_001, 0)]).toEqual(["2:11", "0:00", 1, 2]);
});
