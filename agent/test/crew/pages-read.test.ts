import assert from "node:assert/strict";
import { test } from "node:test";
import { createLookups } from "../../src/crew/lookups.ts";
import { type Misses, createPageReader, withoutOffers } from "../../src/crew/pages-read.ts";
import { makeLibrary } from "./script.ts";

const missing = (url: string) => `## ${url}\n(It could not be read: the site answered 404, there is no such page)`;

test("made-up addresses on a site that keeps leading nowhere aren't tried for ever", async () => {
  const read: string[] = [];
  const misses: Misses = new Map();
  const readPage = createPageReader({ misses, isGiven: (url) => url.endsWith("/given"), read: async (url) => { read.push(url); return missing(url); } });
  for (const path of ["a", "b", "c"]) await readPage(`https://www.site.example/${path}`);
  assert.deepEqual(read, ["https://www.site.example/a", "https://www.site.example/b"]);
  assert.match(await readPage("https://site.example/d"), /Not opened: made-up addresses on site\.example led nowhere/);
  assert.match(await readPage("https://site.example/given"), /404/, "a link that came from somewhere is always read");
  assert.match(await readPage("https://other.example/a"), /404/, "another site has its own count");
  assert.match(await readPage("https://site.example/"), /404/, "a home page is no guess");
  const next = createPageReader({ misses, isGiven: () => false, read: async () => "never" });
  assert.match(await next("https://site.example/e"), /^## .*\n\(Not opened/, "a helper doesn't start guessing all over");
});

test("guesses that work are fine, and the same page twice is said only once", async () => {
  const readPage = createPageReader({ misses: new Map(), isGiven: () => false, read: async (url) => (url.includes("day") ? `## Trains\n${url}\nTrains of ${url}` : `## Home\n${url}\nWelcome`) });
  for (const day of [1, 2, 3, 4]) assert.match(await readPage(`https://rail.example/day${day}`), /Trains of/);
  assert.match(await readPage("https://rail.example/x"), /Welcome/);
  assert.match(await readPage("https://rail.example/y"), /The same page as one you have read/);
});

test("links that a page offers can be followed, but are neither trusted nor a proof", async () => {
  const library = makeLibrary(async ([url]) => `## Passports\n${url}\nFees are on another page\n→ Fees: https://gov.example/fees`);
  const lookups = createLookups(library, { step: () => {}, enough: 5, most: 9 });
  assert.match(await lookups.actions.read_pages({ urls: ["https://gov.example/"] }), /→ Fees: https:\/\/gov\.example\/fees/);
  assert.equal(library.links.isKnown("https://gov.example/fees"), false);
  assert.equal(lookups.seen().includes("/fees"), false);
  library.misses.set("gov.example", 2);
  assert.deepEqual(["https://gov.example/fees", "https://gov.example/made-up"].map(lookups.isHopeless), [false, true]);
  lookups.leaveToHelpers();
  assert.match(lookups.glance("Opened."), /^Opened\.\n\n\(You have read enough/, "looking in the browser counts, after the helpers most of all");
  assert.equal(withoutOffers("a\n→ b: https://x.example\nc"), "a\n\nc");
});
