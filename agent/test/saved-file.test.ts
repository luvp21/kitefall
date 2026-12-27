import assert from "node:assert/strict";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { expectIn, patienceFor, takeSaved } from "../src/saved-file.ts";

let folder: string;
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-saved-")); await writeFile(join(folder, "old.pdf"), "old"); });
after(() => rm(folder, { recursive: true, force: true }));
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("only a button that speaks of a file is worth waiting for", () => {
  assert.ok((patienceFor("Download") ?? 0) > (patienceFor("Receipt 77001") ?? 0), "a receipt may also be a page");
  assert.equal(patienceFor("Search Paid"), null);
});

test("finds the file that a press saved, once all of it is there", async () => {
  const wait = await expectIn(folder);
  const waiting = wait(3000);
  await writeFile(join(folder, "Unconfirmed 1.crdownload"), "half");
  await pause(600);
  await rename(join(folder, "Unconfirmed 1.crdownload"), join(folder, "70010002 (1).pdf"));
  const saved = await waiting;
  assert.equal(saved?.name, "70010002 (1).pdf", "and not the one that was there before");
  assert.equal(String(saved?.data), "half");
});

test("says so if no file came, and stops waiting with the job", async () => {
  assert.equal(await (await expectIn(folder))(100), null);
  assert.equal(await (await expectIn(join(folder, "missing")))(50), null, "a laptop without that folder");
  await assert.rejects((await expectIn(folder))(5000, AbortSignal.abort()));
});

test("tells the agent where the file is, so it neither looks for it nor presses again", async () => {
  const steps: string[] = [];
  const given = { keep: async (name: string) => `Downloaded/${name}`, step: (what: string) => { steps.push(what); } };
  const { path, told } = await takeSaved("Download", async () => ({ name: "receipt.pdf", data: Buffer.from("x") }), given);
  assert.equal(path, "Downloaded/receipt.pdf");
  assert.match(told, /in the work folder as “Downloaded\/receipt\.pdf”, so don't press it again/);
  assert.deepEqual(steps, ["Got receipt.pdf"]);
  assert.match((await takeSaved("Download", async () => ({ name: "all.zip", data: null }), given)).told, /user's Downloads folder/);
  assert.match((await takeSaved("Download", async () => null, given)).told, /no file has come/);
  assert.equal((await takeSaved("View receipt", async () => null, given)).told, "", "it was a page");
});
