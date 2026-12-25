import assert from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Heard, findWays, isOnlyWays, openWays, tellWays } from "../src/ways.ts";
import { script } from "./crew/script.ts";

let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-ways-")); });
after(() => rm(folder, { recursive: true, force: true }));
const saying = (...ways: Record<string, unknown>[]) => script([{ name: "save_ways", args: { ways } }]);
const heard = (text: string, words: string, more: Partial<Heard> = {}): Heard => ({ text, words, isStanding: true, replaces: null, ...more });

test("keeps only what is really in the user's words", async () => {
  const { think } = saying({ way: "Keep it to one page.", words: "One page  only", is_standing: false }, { way: "Always buy from this shop", words: "buy from this shop", is_standing: true });
  assert.deepEqual(await findWays("Too long! one page only", [], [], think), [{ text: "Keep it to one page", words: "One page  only", isStanding: false, replaces: null }]);
});

test("never keeps a phone, card or ID number", async () => {
  const { think } = saying({ way: "Always use 98765 43210", words: "use 98765 43210", is_standing: true });
  assert.deepEqual(await findWays("always use 98765 43210", [], [], think), []);
});

test("an answer that makes no sense teaches nothing", async () => {
  assert.deepEqual(await findWays("hello", [], [], script([{ name: "save_ways", args: { ways: "none" } }]).think), []);
  assert.deepEqual(await findWays("hello", [], [], script([null]).think), []);
});

test("tells a habit on its own from a habit inside a job", () => {
  assert.equal(isOnlyWays("From now on keep documents to one page", [heard("", "From now on keep documents to one page")]), true);
  assert.equal(isOnlyWays("Find a train to Jaipur on Friday, and never show me sleeper class", [heard("", "never show me sleeper class")]), false);
  assert.equal(isOnlyWays("Half a page only", [heard("", "Half a page only", { isStanding: false })]), false);
});

test("a changed habit takes the place of the old one, and stays after a restart", async () => {
  const file = join(folder, "ways.json");
  const ways = await openWays(file);
  await ways.add(heard("Keep documents to one page", "one page"));
  const [first] = ways.list();
  await ways.add(heard("Documents can be two pages", "two pages", { replaces: first.id }));
  await ways.add(heard("documents can be two pages!", "two pages"));
  await ways.add(heard("Prices in rupees", "rupees"));
  const again = await openWays(file);
  assert.deepEqual(again.list().map(({ text }) => text), ["documents can be two pages!", "Prices in rupees"]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await again.forget(again.list()[0].id);
  assert.match(tellWays(again.list()), /- Prices in rupees$/);
  assert.equal(tellWays([]), "");
});
