import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { createKeptSearches } from "../src/kept-searches.ts";
import { isSearchEngine } from "../src/search-engines.ts";
import { search } from "../src/search.ts";

const HOUR = 60 * 60_000;
const realFetch = globalThis.fetch;
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-search-")); });
afterEach(() => { globalThis.fetch = realFetch; });
after(() => rm(folder, { recursive: true, force: true }));

test("the same search later in the day is free, also after a restart", async () => {
  let asked = 0;
  globalThis.fetch = async () => { asked += 1; return Response.json({ organic_results: [{ title: "River", link: "https://river.example/" }] }); };
  const file = join(folder, "searches.json");
  const first = await search("River  Syllabus", "web", undefined, createKeptSearches(file));
  assert.match(first, /river\.example/);
  assert.equal(await search("river syllabus", "web", undefined, createKeptSearches(file)), first);
  assert.equal(asked, 1);
  await search("river syllabus", "products", undefined, createKeptSearches(file));
  assert.equal(asked, 2, "prices are another search");
  assert.equal((await stat(file)).mode & 0o077, 0, "only the user can read it");
});

test("prices are looked up again after three hours, and pages after a day", async () => {
  let clock = 0;
  const kept = createKeptSearches(join(folder, "old.json"), () => clock);
  await kept.keep("mouse", "products", "Rs 499");
  await kept.keep("mouse", "web", "a page");
  clock = 4 * HOUR;
  assert.deepEqual([await kept.find("mouse", "products"), await kept.find("mouse", "web")], [null, "a page"]);
  clock = 25 * HOUR;
  assert.equal(await kept.find("mouse", "web"), null);
});

test("a failed search isn't kept, and running out is said plainly", async () => {
  const kept = createKeptSearches(join(folder, "none.json"));
  globalThis.fetch = async () => new Response("{}", { status: 429 });
  await assert.rejects(search("mouse", "web", undefined, kept), /used up/);
  assert.equal(await kept.find("mouse", "web"), null);
});

test("a broken file is no reason to fail", async () => {
  const file = join(folder, "broken.json");
  await writeFile(file, "{");
  const kept = createKeptSearches(file);
  assert.equal(await kept.find("mouse", "web"), null);
  await kept.keep("mouse", "web", "found");
  assert.match(await readFile(file, "utf8"), /found/);
});

test("knows search engines and go-betweens, but leaves other websites alone", () => {
  for (const url of ["https://www.bing.com/search?q=a", "https://html.duckduckgo.com/html/?q=a", "https://www.google.com/search?q=a", "https://google.co.in/", "https://r.jina.ai/https://a.in/x.pdf", "https://searx.be/search?q=a", "https://lite.duckduckgo.com/"]) assert.equal(isSearchEngine(url), true, url);
  for (const url of ["https://docs.google.com/document/d/1", "https://www.google.com/maps/place/x", "https://www.amazon.in/s?k=a", "https://research.example.com/", "https://river.example/", "nonsense"]) assert.equal(isSearchEngine(url), false, url);
});
