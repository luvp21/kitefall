import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutDashes } from "../src/language.ts";

test("a long dash between two dates becomes “to”, and any other a comma", () => {
  assert.equal(withoutDashes("It runs 18 Jan – 9 Apr 2027"), "It runs 18 Jan to 9 Apr 2027");
  assert.equal(withoutDashes("14 Dec 2026 – 25 Jan 2027, free"), "14 Dec 2026 to 25 Jan 2027, free");
  assert.equal(withoutDashes("Paid – the receipt is here"), "Paid, the receipt is here");
});
