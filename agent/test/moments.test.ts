import assert from "node:assert/strict";
import { test } from "node:test";
import { type Moment, readMoment, readSite, watchMoments } from "../src/moments.ts";

const MINUTE = 60_000;
const youtube: Moment = { kind: "site", name: "YouTube", site: "youtube.com" };

test("reads a website however it is written, and nothing else", () => {
  for (const text of ["youtube.com", "https://www.YouTube.com/feed?x=1", " www.youtube.com/ "]) assert.equal(readSite(text), "youtube.com", text);
  assert.equal(readSite("mail.google.com"), "mail.google.com");
  for (const text of ["", "youtube", "you tube.com", "javascript:alert(1)", "127.0.0.1", "localhost:4747", "a..com"]) assert.equal(readSite(text), null, text);
});
test("knows a website, the laptop, and what it can't notice", () => {
  assert.deepEqual(readMoment("YouTube", "https://youtube.com"), youtube);
  assert.deepEqual(readMoment("my laptop", ""), { kind: "back" });
  assert.equal(readMoment("Steam", ""), "unseen");
  assert.equal(readMoment("  ", "youtube.com"), null);
});

function setUp(moment: Moment, addedAt = 0) {
  let time = 0, idle = 0;
  const reached: string[] = [];
  const watch = watchMoments({ now: () => time, idleMs: async () => idle, list: () => [{ id: "a", moment, addedAt }, { id: "timed", moment: null, addedAt }], onMoment: ({ id }) => { reached.push(id); } });
  return { watch, reached, at: async (minutes: number, idleMinutes: number) => { time = minutes * MINUTE; idle = idleMinutes * MINUTE; await watch.look(); }, wait: (minutes: number) => { time += minutes * MINUTE; } };
}
test("an opened site is asked about once, then left alone for an hour", () => {
  const { watch, reached, wait } = setUp(youtube);
  assert.equal(watch.hasExtension(), false);
  assert.deepEqual(watch.sites(), [{ id: "a", site: "youtube.com" }]);
  assert.equal(watch.hasExtension(), true);
  assert.equal(watch.opened("timed"), false);
  assert.equal(watch.opened("nobody"), false);
  assert.equal(watch.opened("a"), true);
  wait(59);
  assert.equal(watch.opened("a"), false);
  wait(1);
  assert.equal(watch.opened("a"), true);
  assert.deepEqual(reached, ["a", "a"]);
});
test("an open side panel is enough to know the extension is there", () => {
  const { watch } = setUp(youtube);
  watch.meet();
  assert.equal(watch.hasExtension(), true);
});
test("tabs that Kitefall opens itself don't count", () => {
  const { watch, wait } = setUp(youtube);
  watch.openingTabs();
  assert.equal(watch.opened("a"), false);
  wait(1);
  assert.equal(watch.opened("a"), true);
});
test("coming back means a real break first, and then a hand on the laptop", async () => {
  const { reached, at } = setUp({ kind: "back" });
  await at(1, 0);
  await at(2, 0);
  assert.deepEqual(reached, [], "still sitting there");
  for (let minute = 3; minute <= 13; minute += 1) await at(minute, minute - 2);
  assert.deepEqual(reached, [], "nobody is back yet");
  await at(14, 0);
  await at(15, 0);
  assert.deepEqual(reached, ["a"]);
});
test("waking the laptop counts as coming back, but not right after making the plan", async () => {
  const { reached, at } = setUp({ kind: "back" });
  await at(1, 0);
  await at(6, 0);
  assert.deepEqual(reached, [], "the lid was only closed for a moment");
  await at(60, 0);
  assert.deepEqual(reached, ["a"]);
});
