import assert from "node:assert/strict";
import { test } from "node:test";
import { isPlainlyRight, unseenFigures } from "../../src/crew/quick-check.ts";

const seen = "Total Outstanding 0.00\n12922 Superfast 18:20 Rs. 1,927.00 on 19-Dec-2026, tenement 0123456";

test("finds figures that were never read, however they are written", () => {
  assert.deepEqual(unseenFigures("₹1,927 was paid on 19 December 2026 for 0123456, and ₹0.00 is due", seen), []);
  assert.deepEqual(unseenFigures("Train 12922 leaves at 18:20 and costs ₹1,972", seen), ["1972"]);
  assert.deepEqual(unseenFigures("Here are 3 trains, the best in 2027", seen, 2027), [], "a small count and this year are its own");
});

test("is only sure if the figures were read and nothing asked for is missing", async () => {
  const asked: string[] = [];
  const says = (isWhole: boolean) => async (request: string, answer: string) => { asked.push(`${request} / ${answer}`); return isWhole; };
  const answer = { request: "is my tax pending", summary: "Nothing is pending", details: "Total outstanding 0.00", seen };
  assert.equal(await isPlainlyRight(answer, says(true)), true);
  assert.equal(await isPlainlyRight(answer, says(false)), false);
  assert.equal(await isPlainlyRight({ ...answer, details: "You paid 1,972" }, says(true)), false);
  assert.equal(asked.length, 2, "with a wrong figure nobody needs to be asked");
});
