import assert from "node:assert/strict";
import { test } from "node:test";
import { choicesIn, createChoosing } from "../src/choosing.ts";

const PAGE = `Things you can use:\n[1] searchbox From (has: "Pune")\n[2] option PUNE JN - PUNE\n[3] choice PUNE RVLW PETH - RP (suggested for From)\n[4] button Search`;
const choosing = (pages: string[]) => createChoosing({ read: async () => pages.length > 1 ? pages.shift()! : pages[0], wait: async () => {} });

test("finds the suggestions among everything else on a page", () => {
  assert.deepEqual(choicesIn(PAGE), [{ number: 2, label: "PUNE JN - PUNE" }, { number: 3, label: "PUNE RVLW PETH - RP" }]);
});

test("waits for suggestions that come a little later, and says which ones there are", async () => {
  const told = await choosing(["nothing yet", "nothing yet", PAGE]).typed("From");
  assert.match(told, /^Typed\. “From” only takes one/);
  assert.match(told, /\[2\] PUNE JN - PUNE, \[3\] PUNE RVLW PETH - RP/);
});

test("another field has to wait for the choice, but only once", async () => {
  const field = choosing([PAGE]);
  await field.typed("From");
  assert.match(field.before("DD/MM/YYYY") ?? "", /^Not done yet.*“From”.*PUNE JN - PUNE/);
  assert.equal(field.before("DD/MM/YYYY"), null);
});

test("the choice itself, or typing into the same field again, goes on at once", async () => {
  const field = choosing([PAGE]);
  await field.typed("From");
  assert.equal(field.before("PUNE JN - PUNE"), null);
  await field.typed("From");
  assert.equal(field.before("From"), null);
});

test("a field whose suggestions never come holds nothing up", async () => {
  const field = choosing(["nothing"]);
  assert.equal(await field.typed("From"), "Typed. No suggestions came for it.");
  assert.equal(field.before("To"), null);
});

test("a button that is still greyed out is held back, but not for ever", () => {
  const page = choosing(["nothing"]);
  assert.match(page.before("Book Now", true) ?? "", /still greyed out.*such as the day/);
  assert.match(page.before("Book Now", true) ?? "", /still greyed out/);
  assert.equal(page.before("Book Now", true), null, "it only looked as if it was off");
  assert.equal(page.before("Search"), null);
});
