import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sortHanded, tellPick } from "../src/handed-files.ts";

test("a copy under another name is left out, and what a website gave is known also under a new name", async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-handed-"));
  await mkdir(join(folder, "Downloaded"));
  await Promise.all(Object.entries({ "Downloaded/77001.pdf": "new", "Downloaded/55002.pdf": "old", "Receipt new.pdf": "new", "Receipt.pdf": "new", "Receipt old.pdf": "old", "Letter.pdf": "mine" }).map(([name, text]) => writeFile(join(folder, name), text)));
  assert.deepEqual(await sortHanded(folder, ["Receipt new.pdf", "Receipt.pdf", "Receipt old.pdf", "Letter.pdf", "Letter.pdf", "gone.pdf"]), { files: ["Receipt new.pdf", "Receipt old.pdf", "Letter.pdf", "gone.pdf"], fetched: ["Receipt new.pdf", "Receipt old.pdf"] });
  assert.deepEqual(await sortHanded(folder, []), { files: [], fetched: [] });
  assert.match(tellPick(["a.pdf", "b.pdf"]), /2 files, “a\.pdf”, “b\.pdf”/);
  await rm(folder, { recursive: true });
  assert.deepEqual(await sortHanded(folder, ["a.pdf"]), { files: ["a.pdf"], fetched: [] }, "without a folder nothing is lost");
});
