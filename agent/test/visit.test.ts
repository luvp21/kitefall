import assert from "node:assert/strict";
import { test } from "node:test";
import { HELPERS_TOOL } from "../src/crew/helpers.ts";
import { TOOLS, instructions } from "../src/tools.ts";
import { checksAtMost, mayUse, visitRules } from "../src/visit.ts";

const names = [...TOOLS, HELPERS_TOOL].map(({ function: { name } }) => name);
const NOT_FOR_VISITORS = ["hand_over", "open_folder", "look_in_folder", "sort_folder", "put_back", "save_copy", "open_tabs", "send_helpers"];

test("a visitor's agent can't reach folders of the server or wait for a sign-in", () => {
  for (const name of NOT_FOR_VISITORS) assert.equal(mayUse(name, true), false, name);
  assert.deepEqual(names.filter((name) => !mayUse(name, true)).sort(), NOT_FOR_VISITORS.filter((name) => names.includes(name)).sort());
});

test("each of those tools still exists, so none was renamed past the rule", () => {
  assert.deepEqual(NOT_FOR_VISITORS.filter((name) => !names.includes(name)), []);
});

test("a visitor's job is looked at once, and what was found is still put right", () => {
  assert.equal(checksAtMost(2, true), 1);
  assert.equal(checksAtMost(2, false), 2);
});

test("on the user's own laptop nothing changes", () => {
  assert.ok(names.every((name) => mayUse(name, false)));
  assert.equal(visitRules(false, false), "");
  assert.ok(!instructions([], "/work").includes("Kitefall's own server"));
});

test("on our server, the user's own Kitefall knows that files go to the chat", () => {
  const rules = visitRules(false, true);
  assert.match(rules, /Every file you name in files when you finish is sent to them in that chat/);
  assert.match(rules, /Never open a sign-in page/);
  assert.notEqual(rules, visitRules(true, false));
});
