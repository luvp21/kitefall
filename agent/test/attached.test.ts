import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { asAnswer, isOnlyAnswer, attachedPath, carryFiles, keepAttached, onlyFiles, readName, shareFiles, withFiles } from "../src/attached.ts";
import { canSandbox } from "../src/sandbox.ts";

// Asked before the first test is there. A wait between tests can let the cleanup run too early.
const canJail = await canSandbox(tmpdir());
const skip = !canJail && "the sandbox is not allowed here";
let folder = "";
let outside = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-attached-")); outside = await mkdtemp(join(tmpdir(), "kitefall-outside-")); });
after(async () => { await rm(folder, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); });

test("a second file with the same name never replaces the first", { skip }, async () => {
  const bytes = Buffer.from([0xff, 0xd8, 0x00, 0x0a, 0xfe]);
  assert.equal(await keepAttached(folder, "bill.JPG", bytes), "Attached/bill.jpg");
  assert.equal(await keepAttached(folder, "bill.jpg", Buffer.from("two")), "Attached/bill 2.jpg");
  assert.equal(await keepAttached(folder, "bill.jpg", Buffer.from("two")), "Attached/bill 2.jpg", "the same file sent again is not kept twice");
  assert.deepEqual(await readFile(join(folder, "Attached/bill.jpg")), bytes);
});

test("names can't lead to another place or bring a program", () => {
  assert.deepEqual(readName("../../.ssh/बिजली का बिल.pdf"), { stem: "बिजली का बिल", kind: "pdf" });
  assert.deepEqual(readName("$(rm -rf).png"), { stem: "(rm -rf)", kind: "png" });
  for (const name of ["run.sh", "app.desktop", "page.html", "bill", ".pdf.exe", ""]) assert.equal(readName(name), null, name);
  for (const path of ["../secret.pdf", "Attached/../secret.pdf", "Attached/a/b.pdf", "/etc/passwd", "Attached/a\nb.pdf"]) assert.equal(attachedPath.test(path), false, path);
});

test("a link planted in the folder doesn't lead outside it", { skip }, async () => {
  const planted = await mkdtemp(join(tmpdir(), "kitefall-planted-"));
  await symlink(outside, join(planted, "Attached"));
  await assert.rejects(keepAttached(planted, "bill.pdf", Buffer.from("x")));
  assert.deepEqual(await readdir(outside), []);
  await rm(planted, { recursive: true, force: true });
});

test("a photo without words is one job, and words are never lost", () => {
  const files = ["Attached/water bill.jpg", "Attached/b.pdf"];
  assert.equal(onlyFiles(withFiles("", files), files)?.title, "See what “water bill” needs");
  assert.equal(onlyFiles(withFiles("Pay it", files), files), null);
  assert.equal(onlyFiles("Pay it", []), null);
});

test("every job hears about the files, once", () => {
  assert.equal(withFiles("Pay this", []), "Pay this");
  assert.match(withFiles("", ["Attached/bill.jpg"]), /^Read this.*\n.*Attached\/bill\.jpg$/);
  const details = carryFiles("Pay the bill", ["Attached/bill.jpg"]);
  assert.match(details, /^Pay the bill\n.*Attached\/bill\.jpg$/);
  assert.equal(carryFiles(details, ["Attached/bill.jpg"]), details);
});

test("a file goes to the job that names it, and to every job if none does", () => {
  const jobs = [{ details: "Enter the marks from Attached/register.jpg" }, { details: "Clean up Downloads" }];
  assert.deepEqual(shareFiles(jobs, ["Attached/register.jpg"]), jobs);
  assert.ok(shareFiles(jobs, ["Attached/bill.pdf"]).every(({ details }) => details.includes("Attached/bill.pdf")));
});

test("a photo alone is an answer, and nothing is learned from it", () => {
  assert.equal(asAnswer(["Attached/bill.jpg"]), "Here it is.\nAttached, in the work folder: Attached/bill.jpg");
  assert.deepEqual([asAnswer(["Attached/bill.jpg"]), "Here it is. My number is 12"].map(isOnlyAnswer), [true, false]);
});
