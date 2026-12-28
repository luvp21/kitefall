import assert from "node:assert/strict";
import { test } from "node:test";
import { TO_ORDER, askByWhen } from "../src/by-when.ts";
import { createOpenings } from "../src/openings.ts";

const SHOP = "https://shop.example/s?k=sugar";
const order = (message: string, things = ["sugar 1 kg", "AA batteries"]) => `${message}\n${TO_ORDER}\n${things.map((thing) => `- ${thing}`).join("\n")}`;

test("an order from the list is asked about before the shop opens, once", () => {
  const openings = createOpenings(askByWhen(order("it's sunday, order my list")));
  assert.match(openings.refuse(SHOP, "", true) ?? "", /two days okay/);
  openings.did("ask_user");
  assert.equal(openings.refuse(SHOP, "", true), null);
});

test("a question that was asked by itself is not asked again, and nothing waits forever", () => {
  const asked = createOpenings(askByWhen(order("order my list")));
  asked.did("ask_user");
  assert.equal(asked.refuse(SHOP, "", true), null);
  const stubborn = createOpenings(askByWhen(order("order my list")));
  assert.notEqual(stubborn.refuse(SHOP, "", true), null);
  assert.equal(stubborn.refuse(SHOP, "", true), null);
});

test("whoever said by when is not asked", () => {
  for (const message of ["order my list, no hurry", "order my list, I need it by tomorrow", "list order kar do, jaldi", "sab manga do, kal tak chahiye", "order it all, I want it today", "order my list, within 2 days is fine", "मेरी लिस्ट मंगा दो, जल्दी"]) assert.equal(askByWhen(order(message)), null, message);
  for (const message of ["order my list now", "it's the weekend, order it all", "list ka sab manga do", "order everything on my list from the shop today"]) assert.notEqual(askByWhen(order(message)), null, message);
});

test("one thing alone, or another kind of job, is not held up", () => {
  assert.equal(askByWhen(order("order my list", ["sugar 1 kg"])), null);
  assert.equal(askByWhen("put sugar and salt in my cart"), null);
});
