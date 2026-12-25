import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutRepeats } from "../src/split.ts";

const fix = { title: "Fix the mess project", details: "Make the tests pass." };

test("the same job twice becomes one", () => {
  assert.deepEqual(withoutRepeats([fix, { ...fix }]), [fix]);
});
test("a repeat with other capitals, spaces or marks is still a repeat", () => {
  assert.deepEqual(withoutRepeats([fix, { title: " fix the  mess-project! ", details: "Fix bill.js." }]), [fix]);
  assert.deepEqual(withoutRepeats([fix, { title: "Mess tests", details: "make the tests pass" }]), [fix]);
});
test("Hindi titles that differ stay apart", () => {
  const jobs = [{ title: "फॉर्म भरो", details: "फॉर्म भरो" }, { title: "ट्रेन देखो", details: "ट्रेन देखो" }];
  assert.deepEqual(withoutRepeats(jobs), jobs);
});
test("different jobs keep their order", () => {
  const jobs = [fix, { title: "Find a train", details: "Mumbai to Goa." }, { title: "Compare laptops", details: "Under 50,000." }];
  assert.deepEqual(withoutRepeats(jobs), jobs);
});
