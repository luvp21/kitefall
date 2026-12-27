import assert from "node:assert/strict";
import { test } from "node:test";
import { createCompared, isOnlyAQuestion, isOnlyWaiting } from "../src/ask-first.ts";
import { standsFor, tellScrolled } from "../src/standing.ts";

const open = (text: string) => ({ isDone: false, yourStep: { text } });

test("a job doesn't give up over something the user could be asked", () => {
  for (const text of ["Tell me if a waiting list is fine, or another day.", "Let me know which train you want", "Which class do you want?", "Choose another date", "Bata dijiye kaunsi train chahiye"]) assert.equal(isOnlyAQuestion(open(text)), true, text);
});
test("something to do is no question, and neither is anything about a finished job", () => {
  for (const text of ["Pay 845 rupees on the open page", "Sign in on rail.example and send it again", "Send the letter to your HOD"]) assert.equal(isOnlyAQuestion(open(text)), false, text);
  assert.equal(isOnlyAQuestion({ isDone: true, yourStep: { text: "Tell me if you want another one" } }), false);
  assert.equal(isOnlyAQuestion({ isDone: false }), false);
});
test("a command that does nothing is only a way to wait", () => {
  for (const command of ["echo ok", "echo", "sleep 2", "true", " : ", "echo 'one moment'"]) assert.equal(isOnlyWaiting(command), true, command);
  for (const command of ["echo ok > notes.txt", "echo $(cat list.csv)", "sleep 2 && python3 count.py", "ls", "echo a; rm b"]) assert.equal(isOnlyWaiting(command), false, command);
});
test("a button is named with what it belongs to", () => {
  assert.equal(standsFor("GUJARAT MAIL (12902), Runs On: M T W, Train Schedule"), " for GUJARAT MAIL (12902)");
  assert.equal(standsFor("Sponsored, 4.5, Duracell AA batteries, pack of ten, long lasting"), " for Duracell AA batteries");
  assert.equal(standsFor("₹845, 12"), "");
  assert.equal(standsFor(undefined), "");
  assert.ok(standsFor("A name that goes on and on for far longer than anybody would read").length <= 46);
});
test("says whether the words were found on the page", () => {
  assert.match(tellScrolled("12902", true), /Here is “12902”/);
  assert.match(tellScrolled("12902", false), /nowhere on this page/);
  assert.equal(tellScrolled("", true), "Scrolled.");
});
test("after four of the same kind it is told to ask instead of opening more", () => {
  const compared = createCompared();
  assert.deepEqual(["one", "two", "two", "three"].map((train) => compared("AC 3 Tier", ` for ${train}`)), ["", "", "", ""]);
  assert.match(compared("AC 3 Tier", " for four"), /4 of them now.*ask_user/);
  assert.equal(compared("Sleeper", " for four"), "", "another button starts anew");
  assert.equal(compared("Next", ""), "", "a button that stands alone is not compared with anything");
});
