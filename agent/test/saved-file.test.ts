import assert from "node:assert/strict";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { isDamaged } from "../src/damaged.ts";
import { expectIn, patienceFor, takeSaved, untilLeft } from "../src/saved-file.ts";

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

test("a link that is called Download but opens a page holds nothing up", async () => {
  let address = "URL: https://tax.example/dues";
  setTimeout(() => { address = "URL: https://tax.example/receipts"; }, 200);
  const start = Date.now();
  const hasLeft = (signal: AbortSignal) => untilLeft(async () => address, "URL: https://tax.example/dues", signal);
  const { path, told } = await takeSaved("Download Property Tax Receipt", await expectIn(folder), { keep: async (name) => name, step: () => {}, hasLeft });
  assert.deepEqual([path, told], [null, ""]);
  assert.ok(Date.now() - start < 5000, "and not the twenty seconds of a slow receipt");
});

test("a file that comes with the new page is still taken", async () => {
  const wait = await expectIn(folder);
  const hasLeft = async () => { await writeFile(join(folder, "with-page.pdf"), "x"); };
  assert.equal((await takeSaved("Download", wait, { keep: async (name) => name, step: () => {}, hasLeft })).path, "with-page.pdf");
});

test("a PDF that the website sent as text is not kept, and the agent hears why", async () => {
  const good = Buffer.from(Array.from({ length: 60_000 }, (_, index) => (index * index * 31 + index * 7) % 256));
  const broken = Buffer.from(good.toString("utf8"));
  assert.deepEqual([isDamaged("receipt.pdf", good), isDamaged("receipt.pdf", broken), isDamaged("notes.txt", broken)], [false, true, false]);
  const kept: string[] = [];
  const steps: string[] = [];
  const { path, told } = await takeSaved("Download", async () => ({ name: "receipt.pdf", data: broken }), { keep: async (name) => { kept.push(name); return name; }, step: (text) => { steps.push(text); } });
  assert.deepEqual([path, kept, steps], [null, [], ["The website sent that file damaged"]]);
  assert.match(told, /sends it damaged/);
});
