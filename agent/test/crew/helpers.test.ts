import assert from "node:assert/strict";
import { test } from "node:test";
import { type Helper, isSeenIn, readBriefs, sendHelpers, tellLead } from "../../src/crew/helpers.ts";
import { createLookups } from "../../src/crew/lookups.ts";
import { makeLibrary, script } from "./script.ts";

const brief = (name: string) => ({ name, goal: `Find the price of ${name}`, bring_back: "price" });
const read = { name: "read_pages", args: { urls: ["https://www.shop.example/a"] } };
const report = (source: string) => ({ name: "report", args: { facts: [{ text: "It costs 499", source }], missing: "" } });

test("a fact counts only if its page was really in front of the helper", async () => {
  const model = script([read, { name: "report", args: { facts: [{ text: "It costs 499", source: "https://shop.example/a/" }, { text: "It is the best", source: "https://made-up.example/b" }] } }]);
  const [helper] = await sendHelpers([brief("A")], { library: makeLibrary(), said: "compare", show: () => {}, onTokens: () => {}, think: model.think });
  assert.deepEqual(helper.facts.map(({ isSeen }) => isSeen), [true, false]);
  const told = tellLead([helper]);
  assert.match(told, /It costs 499 \[https:\/\/shop\.example\/a\/\]/);
  assert.match(told, /It is the best \[NOT CONFIRMED/);
});

test("they work at the same time, and one that breaks leaves the others alone", async () => {
  let atOnce = 0, most = 0;
  const library = makeLibrary(async (urls) => { atOnce += 1; most = Math.max(most, atOnce); await new Promise((done) => setTimeout(done, 20)); atOnce -= 1; return `## ${urls[0]}`; });
  const shown: (readonly Helper[])[] = [];
  const helpers = await sendHelpers([brief("A"), brief("B"), brief("broken")], {
    library, said: "", onTokens: () => {}, show: (now) => shown.push(now),
    think: async (_model, messages) => {
      if (messages[1].content.includes("broken")) throw new Error("Sarvam is busy");
      return { move: { id: "1", ...(messages.length > 2 ? report("https://www.shop.example/a") : read) }, text: "", tokens: 1 };
    },
  });
  assert.deepEqual(helpers.map(({ state }) => state), ["done", "done", "failed"]);
  assert.equal(most, 2);
  assert.equal(shown[0].length, 3, "all of them are on the board from the start");
  assert.match(tellLead(helpers), /broken \(nothing useful came back\)/);
});

test("helpers never put the user's own details into a search or an address", async () => {
  const library = makeLibrary(async () => { throw new Error("must not be read"); });
  const lookups = createLookups(library, { step: () => {}, enough: 3, most: 5 });
  assert.match(await lookups.actions.read_pages({ urls: ["https://x.example/?q=secret"] }), /own details/);
  assert.match(await lookups.actions.search({ query: "secret", kind: "web" }), /own details/);
  assert.match(await lookups.actions.read_pages({ urls: ["http://127.0.0.1:4747/"] }), /public websites/);
});

test("reading stops at the limit", async () => {
  const lookups = createLookups(makeLibrary(), { step: () => {}, enough: 2, most: 2 });
  await lookups.actions.read_pages(read.args);
  assert.match(await lookups.actions.read_pages(read.args), /read enough/);
  assert.match(await lookups.actions.read_pages(read.args), /No more searching/);
});

test("one question gets no helpers, and never more than four", () => {
  assert.match(String(readBriefs({ helpers: [brief("A")] })), /needs no helper/);
  assert.match(String(readBriefs({ helpers: "all" })), /name, a goal/);
  assert.equal(readBriefs({ helpers: ["A", "B", "C", "D", "E"].map(brief) }).length, 4);
  assert.equal(isSeenIn("see https://x.example/a", ""), false);
});
