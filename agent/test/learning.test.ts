import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createLearning } from "../src/learning.ts";
import { type Heard, openWays } from "../src/ways.ts";

let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-learn-")); });
after(() => rm(folder, { recursive: true, force: true }));

async function make(name: string, find: () => Promise<Heard[]>) {
  const offers = new Map<string, Heard>();
  const learned: string[] = [];
  const ways = await openWays(join(folder, name));
  const learning = createLearning({
    ways, find, knowHow: { list: async () => [], forget: async () => {}, learn: async () => "bank-summary" },
    tasks: () => ({ offer: (id, way) => { offers.set(id, way); }, takeOffer: (id) => { const way = offers.get(id) ?? null; offers.delete(id); return way; }, noteLearned: (_, what) => { learned.push(what); } }),
  });
  return { ways, offers, learned, learning };
}
const way = (text: string, isStanding: boolean): Heard => ({ text, words: text, isStanding, replaces: null });

test("a correction becomes a habit only with the user's yes", async () => {
  const { ways, offers, learning } = await make("a.json", async () => [way("Half a page", false)]);
  await learning.hearAbout("job", "Water notice", "half a page");
  assert.deepEqual([ways.list().length, offers.get("job")?.text], [0, "Half a page"]);
  assert.equal(await learning.settle("job", false), true);
  assert.equal(ways.list().length, 0);
  await learning.hearAbout("job", "Water notice", "half a page");
  await learning.settle("job", true);
  assert.deepEqual(ways.list().map(({ text }) => text), ["Half a page"]);
  assert.equal(await learning.settle("job", true), false, "there is nothing left to answer");
});

test("what holds from now on is kept at once", async () => {
  const { ways, offers, learning } = await make("b.json", async () => [way("Prices in rupees", true)]);
  assert.deepEqual(await learning.keepStanding(await learning.hear("always rupees")), ["Prices in rupees"]);
  assert.deepEqual([ways.list().length, offers.size], [1, 0]);
});

test("a job goes on when learning fails", async () => {
  const { learning } = await make("c.json", async () => { throw new Error("offline"); });
  assert.deepEqual(await learning.hear("anything"), []);
});
