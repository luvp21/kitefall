import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createSaveCopy } from "../src/save-copy.ts";

const made: string[] = [];
after(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))));

async function setUp({ said = "put it on my desktop", answer = "no", isFromPhone = false } = {}) {
  const home = await mkdtemp(join(tmpdir(), "kitefall-copy-"));
  made.push(home);
  const [folder, desktop] = [join(home, "Kitefall"), join(home, "Desktop")];
  await Promise.all([mkdir(join(folder, ".scripts"), { recursive: true }), mkdir(desktop)]);
  await Promise.all([writeFile(join(folder, "deck.pptx"), "slides", { mode: 0o755 }), writeFile(join(folder, "run.sh"), "echo"), writeFile(join(folder, ".scripts/plan.txt"), "x"), writeFile(join(home, "private.pdf"), "secret")]);
  await symlink(join(home, "private.pdf"), join(folder, "link.pdf"));
  const asked: string[] = [];
  const save = createSaveCopy({ home, folder, said, isFromPhone, report: { step: () => {}, ask: async ({ text }) => { asked.push(text); return answer; } } });
  return { save, desktop, asked, folder };
}

test("their own words are enough, in any script", async () => {
  for (const said of ["put it on my desktop", "क्या आप desktop पर डाल दोगे?", "इसे डेस्कटॉप पर रख दो", "ડેસ્કટોપ પર મૂકી દો"]) {
    const { save, desktop, asked } = await setUp({ said });
    assert.match(await save("deck.pptx", "Desktop"), /Desktop folder as deck\.pptx/);
    assert.equal(await readFile(join(desktop, "deck.pptx"), "utf8"), "slides");
    assert.equal((await stat(join(desktop, "deck.pptx"))).mode & 0o111, 0, "never something that can be started");
    assert.deepEqual(asked, []);
  }
});

test("nobody named the folder, so they are asked, and a no is a no", async () => {
  const { save, desktop, asked } = await setUp({ said: "where is my deck?" });
  assert.match(await save("deck.pptx", "Desktop"), /said NO/);
  assert.deepEqual([asked, await readdir(desktop)], [["Put a copy of deck.pptx in Desktop"], []]);
});

test("a file that is there already is never replaced", async () => {
  const { save, desktop } = await setUp();
  await writeFile(join(desktop, "deck.pptx"), "their own");
  assert.match(await save("deck.pptx", "Desktop"), /as deck \(2\)\.pptx/);
  assert.match(await save("deck.pptx", "Desktop"), /deck \(2\)\.pptx is in the user's Desktop folder already/);
  assert.deepEqual([await readFile(join(desktop, "deck.pptx"), "utf8"), await readdir(desktop)], ["their own", ["deck (2).pptx", "deck.pptx"]]);
});

test("only finished documents of the work folder leave it", async () => {
  const { save, desktop } = await setUp();
  for (const file of ["../private.pdf", "link.pdf", ".scripts/plan.txt", "missing.pdf"]) assert.match(await save(file, "Desktop"), /no finished file/);
  assert.match(await save("run.sh", "Desktop"), /Only documents/);
  assert.match(await save("deck.pptx", ".ssh"), /can only go to one of these/);
  assert.match(await save("deck.pptx", "Downloads"), /said NO|no Downloads folder/);
  assert.deepEqual(await readdir(desktop), []);
});

test("from the phone, a file comes in the chat and nobody is asked about a folder", async () => {
  const { save, desktop, asked } = await setUp({ said: "send me the receipt", isFromPhone: true });
  assert.match(await save("deck.pptx", "Desktop"), /sends them deck\.pptx there/);
  assert.deepEqual([asked, await readdir(desktop)], [[], []]);
  const named = await setUp({ said: "put it on my desktop", isFromPhone: true });
  assert.match(await named.save("deck.pptx", "Desktop"), /Desktop folder as deck\.pptx/, "a folder they named themselves still gets one");
});
