import { expect, test } from "vitest";
import { betterValue, cheapestSameModel, isSameModel, parseOffers } from "./offers";

const raw = (over: object) => ({
  title: "boAt Airdopes 141 Bluetooth Earbuds", source: "Example Store", extracted_price: 1399,
  product_link: "https://example.com/p", rating: 4.2, reviews: 900, ...over,
});

test("matches a named model regardless of word order and case", () => {
  expect(isSameModel("boAt Airdopes 141", "Airdopes 141 by BOAT, black")).toBe(true);
});

test("does not confuse a neighbouring model number", () => {
  expect(isSameModel("boAt Airdopes 141", "boAt Airdopes 1410")).toBe(false);
});

test("never claims a generic product is the same model", () => {
  expect(isSameModel("earphones", "Sony earphones")).toBe(false);
  expect(isSameModel("wireless earphones", "Wireless earphones by Sony")).toBe(false);
});

test("drops malformed, second-hand, suspiciously cheap and unsafe results", () => {
  const offers = parseOffers([
    raw({}), raw({ extracted_price: undefined }), raw({ second_hand_condition: "used" }),
    raw({ extracted_price: 199 }), raw({ product_link: "javascript:alert(1)" }),
  ], "boAt Airdopes 141", 1799);
  expect(offers).toHaveLength(1);
});

test("returns nothing when the search response has no list", () => {
  expect(parseOffers(undefined, "x", null)).toEqual([]);
});

test("finds the cheapest listing of the same model", () => {
  const offers = parseOffers([raw({}), raw({ extracted_price: 1299 }), raw({ title: "Other Buds 2", extracted_price: 999 })],
    "boAt Airdopes 141", 1799);
  expect(cheapestSameModel(offers)?.priceInr).toBe(1299);
});

test("only suggests cheaper alternatives with enough good reviews", () => {
  const offers = parseOffers([
    raw({ title: "Few Reviews 1", reviews: 3, rating: 5 }), raw({ title: "Too Costly 2", extracted_price: 2500, rating: 4.9 }),
    raw({ title: "Good Pick 3", rating: 4.4 }), raw({ title: "Poor Pick 4", rating: 3.1 }),
  ], "boAt Airdopes 141", 1799);
  expect(betterValue(offers, 1799)?.title).toBe("Good Pick 3");
});
