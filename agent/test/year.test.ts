import assert from "node:assert/strict";
import { test } from "node:test";
import { headline, letGo, untilNewYear } from "../src/year.ts";

const on = (day: string) => new Date(`${day}T10:00:00`).getTime();

test("the headline follows the year, so it is never about a year that has come and gone", () => {
  assert.equal(headline(on("2026-12-26")), "Don’t carry it into 2027");
  assert.equal(headline(on("2027-01-05")), "What did you carry into 2027?");
  assert.equal(headline(on("2027-06-01")), "What have you been putting off?");
  assert.equal(headline(on("2027-12-01")), "Don’t carry it into 2028");
});

test("what was finished is told in the words of the season", () => {
  assert.deepEqual(["2026-12-26", "2027-01-05", "2027-06-01"].map((day) => letGo(on(day))), ["won’t carry into 2027", "didn’t carry into 2027", "let go"]);
});

test("days are counted to the last evening of the year", () => {
  assert.deepEqual(untilNewYear(on("2026-12-26")), { next: 2027, text: "5 days left in 2026" });
  assert.equal(untilNewYear(on("2026-12-30"))?.text, "1 day left in 2026");
  assert.equal(untilNewYear(new Date("2026-12-31T23:30:00").getTime())?.text, "Last day of 2026");
  assert.equal(untilNewYear(on("2026-11-30")), null, "only in December");
});
