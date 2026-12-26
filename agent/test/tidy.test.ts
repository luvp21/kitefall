import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createTidy, sortInto } from "../src/tidy.ts";
import type { Question } from "../src/worker.ts";

const made: string[] = [];
after(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))));

async function messy({ said = "tidy my downloads", answer = "yes" } = {}) {
  const home = await mkdtemp(join(tmpdir(), "kitefall-tidy-"));
  made.push(home);
  const folder = join(home, "Downloads");
  await mkdir(join(folder, "Old stuff"), { recursive: true });
  const files: Record<string, string> = { "bill march.pdf": "bill", "bill march (1).pdf": "bill", "beach.jpg": "photo", "notes.txt": "notes", "movie.mp4.crdownload": "half", ".secret": "x" };
  for (const [name, content] of Object.entries(files)) await writeFile(join(folder, name), content);
  await symlink("/etc/passwd", join(folder, "link.pdf"));
  const asked: Question[] = [];
  const tidy = createTidy({ home, store: join(home, ".kitefall/tidied"), said, report: { step: () => {}, show: () => {}, ask: async (question) => { asked.push(question); return answer; } } });
  return { folder, asked, tidy };
}
const GROUPS = [{ into: "Bills", endings: ["pdf"] }, { into: "Copies", files: ["bill march (1).pdf"] }, { into: "Photos", endings: [".JPG"] }];

test("shows only loose files, and says which ones are copies", async () => {
  const { tidy, asked } = await messy();
  const told = await tidy.look({ folder: "Downloads" });
  assert.match(told, /^4 files lie loose in Downloads/);
  assert.match(told, /bill march[^|]*\.pdf \|[^\n]*exactly the same as bill march/);
  assert.doesNotMatch(told, /crdownload|secret|link\.pdf/);
  assert.match(told, /there already: Old stuff/);
  assert.equal(asked.length, 0);
});

test("moves after a yes, and puts everything back", async () => {
  const { tidy, folder, asked } = await messy();
  const before = (await readdir(folder)).toSorted();
  await tidy.look({ folder: "Downloads" });
  const told = await tidy.sort({ folder: "Downloads", groups: GROUPS });
  assert.equal(asked[0].text, "Move 3 files in Downloads into 3 folders");
  assert.match(asked[0].detail ?? "", /Copies: 1 file \(bill march \(1\)\.pdf\)[^]*1 file stays in place/);
  assert.match(told, /^3 files moved\. Bills: 1, Copies: 1, Photos: 1\./);
  assert.deepEqual(await readdir(join(folder, "Bills")), ["bill march.pdf"]);
  assert.match(await tidy.putBack({ folder: "Downloads" }), /^3 files are back\. \d empty folders that Kitefall had made are gone again\.$/);
  assert.deepEqual((await readdir(folder)).toSorted(), before);
  assert.match(await tidy.putBack({ folder: "Downloads" }), /moved nothing/);
});

test("sorting in two goes is put back in one", async () => {
  const { tidy, folder, asked } = await messy();
  const before = (await readdir(folder)).toSorted();
  await tidy.look({ folder: "Downloads" });
  await tidy.sort({ folder: "Downloads", groups: [GROUPS[0]] });
  assert.match(await tidy.sort({ folder: "Downloads", groups: [GROUPS[2]] }), /^1 file moved/);
  assert.match(asked[1].detail ?? "", /1 file stays in place/);
  assert.match(await tidy.putBack({ folder: "Downloads" }), /^3 files are back\. \d empty folders that Kitefall had made are gone again\.$/);
  assert.deepEqual((await readdir(folder)).toSorted(), before);
});

test("never replaces a file, on the way in or back", async () => {
  const { tidy, folder } = await messy();
  await mkdir(join(folder, "Bills"));
  await writeFile(join(folder, "Bills/bill march.pdf"), "another one");
  await tidy.look({ folder: "Downloads" });
  assert.match(await tidy.sort({ folder: "Downloads", groups: GROUPS }), /Not moved: bill march\.pdf, as Bills has one with that name/);
  assert.equal(await readFile(join(folder, "Bills/bill march.pdf"), "utf8"), "another one");
  await writeFile(join(folder, "beach.jpg"), "a new photo");
  assert.match(await tidy.putBack({ folder: "Downloads" }), /Not put back: beach\.jpg/);
  assert.equal(await readFile(join(folder, "beach.jpg"), "utf8"), "a new photo");
  assert.equal(await readFile(join(folder, "Photos/beach.jpg"), "utf8"), "photo");
  assert.ok((await readdir(folder)).includes("Bills"), "the user's own folder stays");
});

test("a no moves nothing, and odd places are refused", async () => {
  const { tidy, folder } = await messy({ answer: "no" });
  assert.match(await tidy.sort({ folder: "Downloads", groups: GROUPS }), /look_in_folder/);
  await tidy.look({ folder: "Downloads" });
  assert.match(await tidy.sort({ folder: "Downloads", groups: GROUPS }), /said NO/);
  for (const into of ["../out", "a/b", ".hidden", ""]) assert.match(await tidy.sort({ folder: "Downloads", groups: [{ into, endings: ["pdf"] }] }), /can't be the name/);
  assert.equal((await readdir(folder)).length, 8);
  assert.match(await tidy.look({ folder: ".ssh" }), /Only these folders/);
  assert.match(await tidy.look({ folder: "Pictures" }), /said NO/);
});

test("asks before reading names in a folder the user never mentioned", async () => {
  const { tidy, asked } = await messy({ said: "book a table" });
  await tidy.look({ folder: "Downloads" });
  assert.deepEqual(asked.map(({ text }) => text), ["Read the names of the files in Downloads"]);
});

test("a file named in full goes before one with the right ending, and only to one place", () => {
  const item = (name: string) => ({ name, bytes: 1, at: 0, sameAs: null });
  assert.deepEqual(sortInto([item("a.pdf"), item("b.pdf")], [{ into: "Papers", files: [], endings: ["pdf"] }, { into: "Bills", files: ["b.pdf", "c.pdf"], endings: [] }]), { groups: [{ into: "Papers", files: ["a.pdf"] }, { into: "Bills", files: ["b.pdf"] }], unknown: ["c.pdf"] });
});
