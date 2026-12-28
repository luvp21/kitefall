import assert from "node:assert/strict";
import { test } from "node:test";
import { TOOLS, instructions } from "../src/tools.ts";
import { mayUse, visitRules } from "../src/visit.ts";

const names = TOOLS.map(({ function: { name } }) => name);
const NOT_FOR_VISITORS = ["hand_over", "open_folder", "look_in_folder", "sort_folder", "put_back", "save_copy", "open_tabs"];

test("a visitor's agent can't reach folders of the server or wait for a sign-in", () => {
  for (const name of NOT_FOR_VISITORS) assert.equal(mayUse(name, true), false, name);
  assert.deepEqual(names.filter((name) => !mayUse(name, true)).sort(), NOT_FOR_VISITORS.filter((name) => names.includes(name)).sort());
});

test("each of those tools still exists, so none was renamed past the rule", () => {
  assert.deepEqual(NOT_FOR_VISITORS.filter((name) => !names.includes(name)), []);
});

test("on the user's own laptop nothing changes", () => {
  assert.ok(names.every((name) => mayUse(name, false)));
  assert.equal(visitRules(false), "");
  assert.ok(!instructions([], "/work").includes("Kitefall's own server"));
});
