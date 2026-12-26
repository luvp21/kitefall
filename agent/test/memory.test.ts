import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { blanksIn, findBlanks } from "../src/blanks.ts";
import { type Detail, carriesDetails, openDetails } from "../src/details.ts";
import { askedBefore, findFacts, isOnlyFacts, tellMemory, tellWriting } from "../src/memory.ts";
import { canSandbox } from "../src/sandbox.ts";
import { script } from "./crew/script.ts";

const canJail = await canSandbox(tmpdir());
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-memory-")); });
after(() => rm(folder, { recursive: true, force: true }));
const saying = (facts: unknown[], isOnly = false) => script([{ name: "save_facts", args: { facts, is_only_telling: isOnly } }]);
const HOD = { label: "HOD", value: "Dr. Mehta", person: "HOD", words: "My HOD is Dr. Mehta" };

test("only what is really in the user's words is remembered", async () => {
  const said = "My HOD is Dr. Mehta, roll number 21CS045, write to her";
  const { think } = saying([HOD, { label: "City", value: "Pune", person: "", words: "I live in Pune" }, { label: "Roll number", value: "21CS046", person: "", words: "roll number 21CS045" }, null, { label: "Roll number", value: "21CS045", person: "", words: "roll number 21CS045" }]);
  const { facts } = await findFacts(said, [], undefined, think);
  assert.deepEqual(facts.map(({ label, value, person }) => [label, value, person]), [["HOD", "Dr. Mehta", "HOD"], ["Roll number", "21CS045", undefined]], "a place never said and a number that is off by one are left out");
});

test("secrets are never remembered, whatever they are called", async () => {
  const said = "password tiger, tax ABCDE1234F, card 4111 1111 1111 1111";
  const { think } = saying([{ label: "Password", value: "tiger", person: "", words: "password tiger" }, { label: "Tax", value: "ABCDE1234F", person: "", words: "tax ABCDE1234F" }, { label: "Shop", value: "4111 1111 1111 1111", person: "", words: "card 4111 1111 1111 1111" }]);
  assert.deepEqual((await findFacts(said, [], undefined, think)).facts, []);
});

test("what is known already is not told as new, and an answer without sense teaches nothing", async () => {
  assert.deepEqual((await findFacts("My HOD is Dr. Mehta", [{ label: "hod", value: "Dr Mehta" }], undefined, saying([HOD]).think)).facts, []);
  assert.deepEqual(await findFacts("hello", [], undefined, script([null]).think), { facts: [], isOnly: false });
});

test("telling something is no job, but work with a fact in it stays work", async () => {
  const facts = [HOD];
  assert.equal(isOnlyFacts("My HOD is Dr. Mehta", { facts, isOnly: true }), true);
  assert.equal(isOnlyFacts("My HOD is Dr. Mehta", { facts, isOnly: false }), false);
  assert.equal(isOnlyFacts("My HOD is Dr. Mehta, and please write the leave letter for Monday and Tuesday to them today", { facts, isOnly: true }), false, "too much else was said");
  assert.equal(isOnlyFacts("hello there", { facts: [], isOnly: true }), false);
});

test("a job knows people and places from the start, and phone and address only by name", () => {
  const told = tellMemory([HOD, { label: "Phone", value: "00000 12345" }, { label: "Home address", value: "Lake Road" }, { label: "Email", value: "asha@example.com" }]);
  assert.match(told, /- HOD: Dr\. Mehta\nAlso saved, to be read with my_details .*: Phone, Home address, Email$/);
  assert.ok(!/12345|Lake Road|asha@/.test(told));
  assert.equal(tellMemory([]), "");
  assert.equal(tellWriting("  "), "");
  assert.match(tellWriting("Hi sir, quick one"), /“Hi sir, quick one”$/);
});

test("a question they answered before is noticed", () => {
  const list: Detail[] = [{ label: "Roll number", value: "21" }, HOD];
  assert.deepEqual(askedBefore("What is your roll number, and for how many days?", list).map(({ value }) => value), ["21"]);
  assert.deepEqual(askedBefore("For how many days?", list), []);
});

test("a changed fact takes the place of the old one, and an edited page keeps where it came from", async () => {
  const details = await openDetails(join(folder, "details.json"));
  await details.add({ label: "City", value: "Bhopal" });
  await details.add({ label: "city", value: "Pune", words: "I moved to Pune", at: 1 });
  await details.set([...details.list().map(({ label, value }) => ({ label, value })), { label: "HOD", value: "Dr. Mehta" }]);
  assert.deepEqual((await openDetails(join(folder, "details.json"))).list(), [{ label: "city", value: "Pune", words: "I moved to Pune", at: 1 }, { label: "HOD", value: "Dr. Mehta" }]);
});

test("what they wouldn't say is kept as asked, and never asked again", async () => {
  const { think } = script([{ name: "save_facts", args: { facts: [], not_said: [{ label: "Roll number", words: "rather not say" }, { label: "ATM PIN", words: "rather not say" }, { label: "HOD's email", words: "I forgot" }], is_only_telling: false } }]);
  assert.deepEqual((await findFacts("I'd rather not say", [], "What is your roll number?", think)).notSaid, ["Roll number"], "a secret and something they never said are left out");
  const details = await openDetails(join(folder, "skipped.json"));
  await details.add({ label: "Roll number", value: "", at: 1 });
  assert.deepEqual([details.list(), details.skipped().length], [[], 1]);
  assert.match(tellMemory(details.list(), details.skipped()), /never ask again: Roll number$/);
  await details.add({ label: "roll number", value: "21", at: 2 });
  assert.deepEqual([details.list().length, details.skipped()], [1, []], "they can still say it later");
});

test("a long college name can be searched for, an address can't", () => {
  const list = [{ label: "College", value: "Riverside College of Engineering" }, { label: "Home", value: "12 Lake Road, Bhopal, near the park" }];
  assert.equal(carriesDetails("Riverside College of Engineering exam dates", list), false);
  assert.equal(carriesDetails("shops near 12 Lake Road, Bhopal, near the park", list), true);
});

test("finds blanks somebody was meant to fill in, and no links, ticks or footnotes", () => {
  assert.deepEqual(findBlanks("Dear [HOD's name], I am <your name>, {{date}}. [HOD's name]"), ["[HOD's name]", "<your name>", "{{date}}"]);
  assert.deepEqual(findBlanks("See [the page](https://example.com) [1] [x] [ ] [PDF] <b>bold</b> a[0]"), []);
});

test("looks for blanks in the files that are handed over", { skip: !canJail && "the sandbox is not allowed here" }, async () => {
  await writeFile(join(folder, "letter.txt"), "To\nThe Principal\n[College name]");
  assert.deepEqual(await blanksIn(folder, ["letter.txt", "gone.docx", "marks.xlsx"]), ["[College name]"]);
});
