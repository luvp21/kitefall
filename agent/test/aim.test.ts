import assert from "node:assert/strict";
import { test } from "node:test";
import { missed } from "../src/aim.ts";

test("a number that belongs to something else is caught", () => {
  assert.match(missed(3, "Add Coffee powder 200 g to cart", "Add Coffee powder 50 g to cart") ?? "", /\[3\] is “Add Coffee powder 200 g to cart”, not/);
  assert.ok(missed(1, "1", "10"));
  assert.ok(missed(2, "नाम", "शहर"));
});

test("the same name, written a little differently, is fine", () => {
  assert.equal(missed(4, "Add Coffee powder 50 g to cart", "Coffee powder 50 g"), null);
  assert.equal(missed(1, "Full name *", "full name"), null);
  assert.equal(missed(1, "To", "input To"), null);
  assert.equal(missed(1, "To", "[1] input To"), null);
  assert.ok(missed(1, "To", "input Subject"));
  assert.equal(missed(7, "I am a student", "I am a student (not ticked)"), null);
});

test("without a name on either side there is nothing to compare", () => {
  assert.equal(missed(1, "", "Close"), null);
  assert.equal(missed(1, "Submit", undefined), null);
});
