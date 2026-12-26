import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openDetails } from "../src/details.ts";
import { createLearning } from "../src/learning.ts";
import { NOTHING_TOLD, type Told } from "../src/memory.ts";
import { type Heard, openWays } from "../src/ways.ts";

let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-learn-")); });
after(() => rm(folder, { recursive: true, force: true }));

async function make(name: string, find: () => Promise<Heard[]>, told: Told = NOTHING_TOLD, isRemembering = true) {
  const offers = new Map<string, Heard>();
  const learned: string[] = [];
  const ways = await openWays(join(folder, name));
  const details = await openDetails(join(folder, `about-${name}`));
  const learning = createLearning({
    ways, find, details, isRemembering: () => isRemembering, findAbout: async () => told, knowHow: { list: async () => [], forget: async () => {}, learn: async () => "bank-summary" },
    tasks: () => ({ offer: (id, way) => { offers.set(id, way); }, takeOffer: (id) => { const way = offers.get(id) ?? null; offers.delete(id); return way; }, noteLearned: (_, what) => { learned.push(what); } }),
  });
  return { ways, details, offers, learned, learning };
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

test("an answer is remembered for the next job, unless the user switched that off", async () => {
  const told: Told = { facts: [{ label: "Roll number", value: "21", words: "it is 21" }], isOnly: false };
  const on = await make("e.json", async () => [], told);
  assert.deepEqual((await on.learning.hearAnswer("What is your roll number?", "it is 21")).map(({ label }) => label), ["Roll number"]);
  assert.deepEqual(on.details.list().map(({ value, words }) => [value, words]), [["21", "it is 21"]]);
  const off = await make("f.json", async () => [], told, false);
  assert.deepEqual(await off.learning.hearAnswer("What is your roll number?", "it is 21"), []);
  assert.deepEqual(await off.learning.introduce("it is 21"), { facts: ["Roll number: 21"], noted: [] }, "telling it on purpose still counts");
});

test("not wanting to say is an answer too, but never replaces what is known", async () => {
  const { details, learning } = await make("h.json", async () => [], { facts: [], isOnly: false, notSaid: ["Roll number", "HOD"] });
  await details.add({ label: "HOD", value: "Dr. Mehta" });
  await learning.hearAnswer("What is your roll number, and who is your HOD?", "leave it out");
  assert.deepEqual([details.list().map(({ value }) => value), details.skipped().map(({ label }) => label)], [["Dr. Mehta"], ["Roll number"]]);
});

test("whoever tells about themselves means it from now on", async () => {
  const { ways, learning } = await make("g.json", async () => [way("Keep emails short", false)]);
  assert.deepEqual(await learning.introduce("I like short emails"), { facts: [], noted: ["Keep emails short"] });
  assert.equal(ways.list().length, 1);
});
