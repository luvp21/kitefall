import { expect, test } from "vitest";
import { type Cart, extraCharges, readingFor, tidyName } from "./cart";

const cart = (over: Partial<Cart> = {}): Cart => ({
  is_cart: true, store: "Blinkit", total_inr: 120,
  items: [{ name: "Pine Christmas Tree Without Decoration (Ar...", quantity: 1, price_inr: 59 }], ...over,
});

test("works out what is paid beyond the items", () => expect(extraCharges(cart())).toBe(61));

test("reports no extra when the total is missing, equal or discounted", () => {
  expect(extraCharges(cart({ total_inr: null }))).toBeNull();
  expect(extraCharges(cart({ total_inr: 59 }))).toBeNull();
  expect(extraCharges(cart({ total_inr: 40 }))).toBeNull();
});

test("starts the consultation with exact amounts and the first missing question", () => {
  const { facts, asked, reply } = readingFor(cart());
  expect(facts).toMatchObject({ product: "Pine Christmas Tree Without Decoration", store: "Blinkit", priceInr: 59, extraInr: 61 });
  expect(asked).toEqual(["use"]);
  expect(reply).toContain("₹59");
  expect(reply).toContain("₹120");
  expect(reply).toContain("₹61");
});

test("asks about the costliest item in a mixed cart", () => {
  const items = [{ name: "Milk", quantity: 2, price_inr: 60 }, { name: "Earphones", quantity: 1, price_inr: 1799 }];
  expect(readingFor(cart({ items, total_inr: 1859 })).facts.product).toBe("Earphones");
});

test("asks for a better screenshot when items or the cart are missing", () => {
  expect(readingFor(cart({ items: [] })).reply).toContain("scroll");
  expect(readingFor(cart({ is_cart: false })).reply).toContain("cart nahi");
});

test("tidies names cut short by the app and leaves full names alone", () => {
  expect(tidyName("Santa Cap (Red & White...")).toBe("Santa Cap");
  expect(tidyName("Phone (128 GB)")).toBe("Phone (128 GB)");
});
