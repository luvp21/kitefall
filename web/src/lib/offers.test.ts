import { expect, test } from "vitest";
import { betterValue, isSameModel, parseOffers, sameModelForLess, searchName } from "./offers";

const raw = (over: object) => ({
  title: "boAt Airdopes 141 Bluetooth Earbuds", source: "Flipkart", extracted_price: 1399,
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

test("treats upgraded versions, kits and combos as different products", () => {
  expect(isSameModel("boAt Airdopes 141", "boAt Airdopes 141 Pro Buds")).toBe(false);
  expect(isSameModel("boAt Airdopes 141", "boAt Airdopes 141 Gen 2")).toBe(false);
  expect(isSameModel("Sony ZV-E10", "Sony ZV-E10 II Mirrorless Camera")).toBe(false);
  expect(isSameModel("DJI Osmo Pocket 3", "DJI Osmo Pocket 3 Creator Combo")).toBe(false);
  expect(isSameModel("Sony ZV-E10 II", "Sony ZV-E10 II Mirrorless Camera")).toBe(true);
});

test("ignores the extra description a cart adds to the name", () => {
  expect(isSameModel("boAt Airdopes 141 Bluetooth Earbuds (Black)", "boAt Airdopes 141")).toBe(true);
  expect(isSameModel("boAt Airdopes 141 Bluetooth Earbuds", "boAt Airdopes 161")).toBe(false);
  expect(isSameModel("boAt Airdopes 141 Bluetooth Earbuds", "boAt Airdopes 141 Pro Buds")).toBe(false);
});

test("searches by model when there is one, and by the full name when there isn't", () => {
  expect(searchName("boAt Airdopes 141 Bluetooth Earbuds (Black)")).toBe("boat airdopes 141");
  expect(searchName("Pine Christmas Tree Without Decoration")).toBe("Pine Christmas Tree Without Decoration");
  expect(searchName("wireless earbuds")).toBe("wireless earbuds");
});

test("understands that 750W and 750 Watt are the same", () => {
  expect(isSameModel("Prestige Iris 750W", "Prestige Iris 750 Watt Mixer Grinder")).toBe(true);
});

const same = (list: object[], quoted: number | null = 1799, store: string | null = null) =>
  sameModelForLess(parseOffers(list, "boAt Airdopes 141", quoted), quoted, store);

test("finds the cheapest same model at a known store or the brand's own shop", () => {
  expect(same([raw({}), raw({ source: "boAt", extracted_price: 1199 })])?.store).toBe("boAt");
});

test("does not send people to unknown shops or importers", () => {
  expect(same([raw({ source: "Random Deals", extracted_price: 999 }), raw({ source: "ubuy.co.in", extracted_price: 999 })])).toBeNull();
});

test("ignores savings too small to matter, and the store they are already using", () => {
  expect(same([raw({ extracted_price: 1749 })])).toBeNull();
  expect(same([raw({ source: "blinkit.com", extracted_price: 1399 })], 1799, "Blinkit")).toBeNull();
});

test("needs a quoted price before claiming a saving", () => expect(same([raw({})], null)).toBeNull());

test("shows a repeated listing once, at its lowest price", () => {
  const offers = parseOffers([raw({}), raw({ extracted_price: 1299 }), raw({})], "boAt Airdopes 141", 1799);
  expect(offers.map((offer) => offer.priceInr)).toEqual([1299]);
});

test("only suggests cheaper alternatives with enough good reviews", () => {
  const offers = parseOffers([
    raw({ title: "Few Reviews 1", reviews: 3, rating: 5 }), raw({ title: "Too Costly 2", extracted_price: 2500, rating: 4.9 }),
    raw({ title: "Good Pick 3", rating: 4.4 }), raw({ title: "Poor Pick 4", rating: 3.1 }),
  ], "boAt Airdopes 141", 1799);
  expect(betterValue(offers, 1799)?.title).toBe("Good Pick 3");
});
