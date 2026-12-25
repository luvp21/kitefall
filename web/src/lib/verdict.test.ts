import { expect, test } from "vitest";
import { EMPTY_FACTS } from "./facts";
import { describeCase, onlyKnownPrices, rupees, verdictCriteria } from "./verdict";

test("switch is not offered when there is nothing to switch to", () => {
  expect(verdictCriteria(false)).not.toHaveProperty("switch");
  expect(verdictCriteria(true)).toHaveProperty("switch");
});

test("accepts prices we were given, with or without Indian commas", () => {
  expect(onlyKnownPrices("₹1,00,000 ka camera, ya 45000 wala", [100000, 45000])).toBe(true);
});

test("rejects a price the model invented", () => {
  expect(onlyKnownPrices("Ye ₹1,299 mein mil jayega", [1799])).toBe(false);
});

test("allows small everyday numbers", () => {
  expect(onlyKnownPrices("Saal mein 2 trip ke liye?", [])).toBe(true);
});

test("says plainly when facts and offers are missing", () => {
  const text = describeCase({ ...EMPTY_FACTS, product: "earphones" }, null, null, true);
  expect(text).toContain("Quoted price: not stated.");
  expect(text).toContain("Same model for less: none found.");
});

test("never implies prices were checked when they were not", () => {
  const text = describeCase({ ...EMPTY_FACTS, product: "earphones" }, null, null, false);
  expect(text).toContain("NOT checked");
  expect(text).not.toContain("none found");
});

test("formats rupees the Indian way", () => expect(rupees(100000)).toBe("₹1,00,000"));

test("checks prices written in Hindi, Gujarati and Tamil digits too", () => {
  expect(onlyKnownPrices("४५०० रुपये", [4500])).toBe(true);
  expect(onlyKnownPrices("१२९९ रुपये", [4500])).toBe(false);
  expect(onlyKnownPrices("૧૭૯૯", [1799])).toBe(true);
  expect(onlyKnownPrices("௧௭௯௯", [1799])).toBe(true);
});
