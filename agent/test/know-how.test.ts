import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { parse } from "yaml";
import { type Lesson, openKnowHow } from "../src/know-how.ts";
import { script } from "./crew/script.ts";

const folders: string[] = [];
let folder = "";
beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-know-")); folders.push(folder); });
after(() => Promise.all(folders.map((path) => rm(path, { recursive: true, force: true }))));

const lesson = (more: Partial<Lesson> = {}): Lesson => ({
  request: "sum up my bank file", plan: ["Read it"], doneWhen: ["Refunds are taken off"], used: [], seconds: 90, corrections: [], scripts: [{ name: "sum.py", content: "print(40)" }],
  did: [{ purpose: "Adding up", command: "python3 .scripts/sum.py", isOk: true, output: "40" }], ...more,
});
const save = (name = "bank-summary", more = {}) => ({ name: "save_know_how", args: { name, description: "For adding up spending: from a bank file", steps: ["Look at the columns", "Run the script"], watch_out: ["Dates come in two formats"], ...more } });

test("keeps a job as an open skill with its script, and counts how often it helped", async () => {
  const book = openKnowHow(folder, { think: script([save()]).think });
  assert.equal(await book.learn(lesson()), "bank-summary");
  const text = await readFile(join(folder, "bank-summary", "SKILL.md"), "utf8");
  assert.deepEqual(parse(text.split("---\n")[1]), { name: "bank-summary", description: "For adding up spending: from a bank file" });
  assert.match(text, /Dates come in two formats[^]*print\(40\)/);
  assert.equal(await readFile(join(folder, "bank-summary", "scripts", "sum.py"), "utf8"), "print(40)");

  assert.equal(await book.learn(lesson({ used: ["bank-summary"], seconds: 30 })), null);
  const [known] = await book.list();
  assert.deepEqual([known.description, known.uses, known.firstSeconds, known.lastSeconds], ["For adding up spending: from a bank file", 1, 90, 30]);
});

test("writes it anew when something had to be corrected", async () => {
  const model = script([save(), save("bank-summary", { watch_out: ["Rent is in lakhs"] })]);
  const book = openKnowHow(folder, { think: model.think });
  await book.learn(lesson());
  assert.equal(await book.learn(lesson({ used: ["bank-summary"], corrections: ["Rent was read as 1"], seconds: 40 })), "bank-summary");
  assert.match(model.last(), /Rent was read as 1/);
  assert.match(await readFile(join(folder, "bank-summary", "SKILL.md"), "utf8"), /Rent is in lakhs/);
  const [known] = await book.list();
  assert.deepEqual([known.uses, known.firstSeconds, known.lastSeconds], [1, 90, 40]);
});

test("never touches a skill the user made", async () => {
  await mkdir(join(folder, "bank-summary"));
  await writeFile(join(folder, "bank-summary", "SKILL.md"), "mine");
  const book = openKnowHow(folder, { think: script([save()]).think });
  assert.equal(await book.learn(lesson()), null);
  await book.forget("bank-summary");
  assert.equal(await readFile(join(folder, "bank-summary", "SKILL.md"), "utf8"), "mine");
  assert.deepEqual(await book.list(), []);
});

test("a name that is a path is refused", async () => {
  const book = openKnowHow(folder, { think: script([save("../evil")]).think });
  assert.equal(await book.learn(lesson()), null);
  await book.forget("../evil");
  assert.deepEqual(await book.list(), []);
});

test("a long script is kept, but not written out", async () => {
  const long = `print(1)\n${"# more\n".repeat(4000)}`;
  const book = openKnowHow(folder, { think: script([save()]).think });
  await book.learn(lesson({ scripts: [{ name: "long.py", content: long }] }));
  assert.equal(await readFile(join(folder, "bank-summary", "scripts", "long.py"), "utf8"), long);
  assert.ok((await readFile(join(folder, "bank-summary", "SKILL.md"), "utf8")).length < 2000);
});

test("a built-in skill is never hidden, and two lessons at once don't meet", async () => {
  const book = openKnowHow(folder, { think: script([save("letters"), save("bank-summary")]).think, taken: ["letters"] });
  assert.deepEqual(await Promise.all([book.learn(lesson()), book.learn(lesson())]), ["my-letters", "bank-summary"]);
  assert.equal((await book.list()).length, 2);
});

test("forgets what it learned", async () => {
  const book = openKnowHow(folder, { think: script([save()]).think });
  await book.learn(lesson());
  await book.forget("bank-summary");
  assert.deepEqual(await book.list(), []);
});
