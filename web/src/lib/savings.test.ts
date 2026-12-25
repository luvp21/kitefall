import { expect, test } from "vitest";
import type { Offer } from "./offers";
import { type Book, type Entry, EMPTY_BOOK, goalContext, parseBook, savingChoices, totalSaved, withEntry, withoutEntry } from "./savings";
import type { Decision } from "./verdict";

const offer = { title: "boAt Airdopes 141", store: "boAt", priceInr: 1199 } as Offer;
const decision = (given: Partial<Decision>): Decision => ({ verdict: "switch", confidence: 0.9, line: "", sameForLess: null, alternative: null, ...given });
const entry = (id: string, amountInr: number): Entry => ({ id, product: "Earphones", how: "cheaper", amountInr });
const goa: Book = { goal: { name: "Goa trip", targetInr: 20000 }, entries: [entry("a", 600), entry("b", 1799)] };

test("offers the real saving when switching, or the full price when skipping", () => {
  expect(savingChoices(decision({ sameForLess: offer }), 1799)).toEqual([
    { how: "cheaper", amountInr: 600 }, { how: "skipped", amountInr: 1799 },
  ]);
});

test("a skip or wait can only save by not buying", () => {
  expect(savingChoices(decision({ verdict: "skip", sameForLess: offer }), 1799)).toEqual([{ how: "skipped", amountInr: 1799 }]);
  expect(savingChoices(decision({ verdict: "wait" }), 1799)).toEqual([{ how: "skipped", amountInr: 1799 }]);
});

test("claims no saving when he says to buy, or when the price is unknown", () => {
  expect(savingChoices(decision({ verdict: "buy", sameForLess: offer }), 1799)).toEqual([]);
  expect(savingChoices(decision({ verdict: "skip" }), null)).toEqual([]);
});

test("adds up entries and can take one back without changing the original", () => {
  const more = withEntry(goa, entry("c", 1));
  expect(totalSaved(more)).toBe(2400);
  expect(totalSaved(withoutEntry(more, "b"))).toBe(601);
  expect(totalSaved(goa)).toBe(2399);
});

test("an odd product name never makes the ledger unreadable", () => {
  for (const product of ["", "x".repeat(900)]) {
    const book = withEntry(goa, { ...entry("c", 1), product });
    expect(parseBook(JSON.stringify(book))).toEqual(book);
  }
  expect(() => withEntry(goa, entry("c", -1))).toThrow();
});

test("tells him the goal and what is saved, or nothing without a goal", () => {
  expect(goalContext(goa)).toEqual({ name: "Goa trip", targetInr: 20000, savedInr: 2399 });
  expect(goalContext(EMPTY_BOOK)).toBeNull();
});

test("reads a stored ledger, and starts fresh when it is missing or damaged", () => {
  expect(parseBook(JSON.stringify(goa))).toEqual(goa);
  for (const damaged of [null, "", "{", '{"goal":null}', '{"goal":null,"entries":[{"amountInr":-5}]}']) expect(parseBook(damaged)).toEqual(EMPTY_BOOK);
});
