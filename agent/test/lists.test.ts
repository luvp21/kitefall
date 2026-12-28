import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type Heard, createLists, openShelf, speaksOfList, tellList } from "../src/lists.ts";

const folder = await mkdtemp(join(tmpdir(), "lists-"));
after(() => rm(folder, { recursive: true }));
let count = 0;
const heard = (over: Partial<Heard>): Heard => ({ action: "none", list: "shopping", items: [], rest: "", ...over });
const start = async (answers: Heard[], file = join(folder, `${count += 1}.json`)) => ({ file, lists: createLists(await openShelf(file), async () => answers.shift() ?? heard({})) });

test("only a message that may be about a list costs a question to the model", () => {
  for (const text of ["add sugar to my list", "shampoo khatam ho gaya", "remember to order tea", "yaad rakhna, doodh lana hai", "लिस्ट में चीनी डाल दो", "sugar is finished", "we need tea", "we ran out of soap"]) assert.ok(speaksOfList(text, false), text);
  for (const text of ["remind me at 8 to call mumma", "8 baje yaad dilana", "which trains go to Pune?", "order this charger on amazon", "we need to submit the form", "is the match over?"]) assert.ok(!speaksOfList(text, false), text);
  assert.ok(speaksOfList("order everything", true));
});

test("things collect over the week, and the same thing is there only once", async () => {
  const { lists, file } = await start([heard({ action: "add", items: ["Sugar 1 kg"] }), heard({ action: "add", items: ["sugar 1 kg", "Tea"] })]);
  await lists.hear("add sugar 1 kg to my list");
  const second = await lists.hear("put sugar 1 kg and tea on my list");
  assert.deepEqual([second?.changed, second?.items], [["Tea"], ["Sugar 1 kg", "Tea"]]);
  const again = createLists(await openShelf(file), async () => heard({ action: "show" }));
  assert.deepEqual((await again.hear("what's on my list?"))?.items, ["Sugar 1 kg", "Tea"]);
});

test("an order takes the whole list along, and only a finished job takes it off", async () => {
  const { lists } = await start([heard({ action: "add", items: ["Tea", "Soap"] }), heard({ action: "do" }), heard({ action: "do" }), heard({ action: "show" })]);
  await lists.hear("add tea and soap to my list");
  const order = await lists.hear("order my list from amazon");
  assert.match(order?.work ?? "", /^order my list from amazon\n[\s\S]*- Tea\n- Soap$/);
  await lists.follow(order!, "job-1");
  await lists.review([{ id: "job-1", status: "failed", result: null }]);
  const retry = await lists.hear("order my list again");
  assert.deepEqual(retry?.items, ["Tea", "Soap"]);
  await lists.follow(retry!, "job-2");
  await lists.review([{ id: "job-2", status: "done", result: { isDone: true } }]);
  assert.deepEqual((await lists.hear("what's on my list"))?.items, []);
});

test("what was added while the order runs stays for next time", async () => {
  const { lists } = await start([heard({ action: "add", items: ["Tea"] }), heard({ action: "do" }), heard({ action: "add", items: ["Rice"] }), heard({ action: "show" })]);
  await lists.hear("add tea to my list");
  await lists.follow((await lists.hear("order my list"))!, "job");
  await lists.hear("add rice to my list");
  await lists.review([{ id: "job", status: "done", result: { isDone: true } }]);
  assert.deepEqual((await lists.hear("show my list"))?.items, ["Rice"]);
});

test("something is taken off by its plain name", async () => {
  const { lists } = await start([heard({ action: "add", items: ["Sugar 1 kg", "Tea"] }), heard({ action: "remove", items: ["sugar"] })]);
  await lists.hear("add sugar 1 kg and tea to my list");
  const told = await lists.hear("take sugar off my list");
  assert.deepEqual([told?.changed, told?.items], [["Sugar 1 kg"], ["Tea"]]);
});

test("other work in the same message goes on, and a message about something else is left alone", async () => {
  const { lists } = await start([heard({ action: "add", items: ["Tea"], rest: "find a train to Goa" }), heard({})]);
  assert.equal((await lists.hear("add tea to my list and find a train to Goa"))?.work, "find a train to Goa");
  assert.equal(await lists.hear("remember that my HOD is Dr. Mehta"), null);
});

test("an empty list starts no work, and says so", async () => {
  const { lists } = await start([heard({ action: "do" })]);
  const told = await lists.hear("order everything on my list");
  assert.deepEqual([told?.work, tellList(told!, false)], ["", "Your shopping list is empty. Send me things as you think of them, such as “add sugar to my list”."]);
});

test("a model that can't be reached never loses the message", async () => {
  const lists = createLists(await openShelf(join(folder, "down.json")), async () => { throw new Error("offline"); });
  assert.equal(await lists.hear("add tea to my list"), null);
});

test("looking up the prices of a list takes nothing off it", async () => {
  const { lists } = await start([heard({ action: "add", items: ["Tea"] }), heard({ action: "use" })]);
  await lists.hear("add tea to my list");
  const told = await lists.hear("find the prices of everything on my list");
  assert.match(told?.work ?? "", /- Tea$/);
  assert.equal(told?.action, "use");
});
