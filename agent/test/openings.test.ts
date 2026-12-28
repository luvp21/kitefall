import assert from "node:assert/strict";
import { test } from "node:test";
import { createOpenings } from "../src/openings.ts";

const FORM = "https://paperlane.example/internship";
const HOME = "https://paperlane.example/";
const ELSEWHERE = "https://other.example/";

test("the page it is on is not opened again at first, but once more if it is broken or needed empty", () => {
  const openings = createOpenings();
  assert.match(openings.refuse(FORM, FORM, true) ?? "", /on this page already/);
  assert.equal(openings.refuse(FORM, FORM, true), null);
});

test("going back and forth between pages without doing anything ends in a question to the user", () => {
  const openings = createOpenings();
  for (const url of [FORM, HOME, FORM]) assert.equal(openings.refuse(url, ELSEWHERE, true), null);
  assert.match(openings.refuse(`${FORM}/`, HOME, true) ?? "", /opened this page twice.*ask_user/);
});

test("a page may be opened as often as something was done in between", () => {
  const openings = createOpenings();
  for (let round = 0; round < 6; round += 1) { assert.equal(openings.refuse(FORM, HOME, true), null); openings.did("click"); }
  for (const look of ["read_pages", "scroll_down"]) { assert.equal(openings.refuse(FORM, HOME, true), null); openings.did(look); }
  assert.notEqual(openings.refuse(FORM, HOME, true), null);
});

test("making up one address after another is stopped, and the way back to a real page stays open", () => {
  const openings = createOpenings();
  for (const end of ["", "?new", "/writing"]) assert.equal(openings.refuse(FORM + end, ELSEWHERE, false), null);
  assert.match(openings.refuse(`${FORM}/apply`, ELSEWHERE, false) ?? "", /making up addresses.*ask_user/);
  assert.equal(openings.refuse(FORM, ELSEWHERE, false), null);
});

test("addresses from a search and those of other websites are no guesses on this one", () => {
  const openings = createOpenings();
  for (let page = 0; page < 8; page += 1) assert.equal(openings.refuse(`${HOME}${page}`, ELSEWHERE, true), null);
  for (const name of ["one", "two", "three", "four"]) assert.equal(openings.refuse(`https://${name}.example/`, ELSEWHERE, false), null);
});
