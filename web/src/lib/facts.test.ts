import { expect, test } from "vitest";
import { EMPTY_FACTS, mergeFacts, nextQuestion, parseFacts } from "./facts";

test("drops placeholder answers the model makes up for missing facts", () => {
  expect(parseFacts({ product: "Sony camera", urgency: "not stated", use: "unknown", owns: "" }))
    .toEqual({ ...EMPTY_FACTS, product: "Sony camera" });
});

test("keeps 'nothing' as a real answer about what the shopper owns", () => {
  expect(parseFacts({ owns: "nothing" }).owns).toBe("nothing");
});

test("ignores impossible prices", () => {
  expect(parseFacts({ price_inr: -5 }).priceInr).toBeNull();
  expect(parseFacts({ price_inr: "abc" }).priceInr).toBeNull();
});

test("a missing fact never erases a known one, and a new one replaces it", () => {
  const known = { ...EMPTY_FACTS, product: "earphones", priceInr: 1799 };
  expect(mergeFacts(known, { ...EMPTY_FACTS, priceInr: 1499 })).toEqual({ ...known, priceInr: 1499 });
});

test("asks for the product before anything else", () => {
  expect(nextQuestion(EMPTY_FACTS, [])).toBe("product");
});

test("asks only about facts that are still missing", () => {
  expect(nextQuestion({ ...EMPTY_FACTS, product: "earphones", priceInr: 1799 }, [])).toBe("use");
});

test("does not repeat a question the shopper ignored", () => {
  expect(nextQuestion({ ...EMPTY_FACTS, product: "earphones" }, ["price"])).toBe("use");
});

test("stops after three follow-up questions", () => {
  expect(nextQuestion({ ...EMPTY_FACTS, product: "earphones" }, ["product", "price", "use", "owns"])).toBeNull();
});
