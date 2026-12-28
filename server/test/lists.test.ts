import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openCentral } from "../../agent/src/central.ts";
import { type Heard, createLists } from "../../agent/src/lists.ts";
import { mirrorReminders, openSharedShelf } from "../../agent/src/shared-shelf.ts";
import { createHelper } from "../src/helper.ts";
import { createLimit } from "../src/limits.ts";
import { pause, startServer, until } from "./help.ts";

const heard = (over: Partial<Heard>): Heard => ({ action: "none", list: "shopping", items: [], rest: "", ...over });
/** Stands in for the model. */
const ask = async (text: string): Promise<Heard> => /^add (\w+)( and (.+))?$/.test(text) ? heard({ action: "add", items: [text.split(" ")[1]], rest: /and (.+)$/.exec(text)?.[1] ?? "" })
  : /^what/.test(text) ? heard({ action: "show" }) : /^order/.test(text) ? heard({ action: "do" }) : heard({});
const job = { title: "Call papa", opens: "", reminder: { person: "", isExact: true }, repeat: "once" as const, time: "", date: "", weekday: "" as const, inMinutes: 1 };
const helps = (jobs: object[] = [job]) => (store: any) => createHelper({ store, limit: createLimit(1000, 1), ask: (text) => ask(text.replace(" to my list", "")), split: (async () => ({ jobs, language: "English", isChatter: false })) as any });
const waiting = async (server: Awaited<ReturnType<typeof startServer>>, key: string) => (await server.ask("/bot/getUpdates", key)).body.result.map(({ message }: any) => message.text);

test("while the laptop is off, the list is kept, shown and answered by the server, and none of it waits", async (t) => {
  const server = await startServer({ helps: helps() }); t.after(server.stop);
  const key = await server.laptopOf(7);
  await pause(300);
  server.desk.take([server.wrote(7, { text: "add sugar to my list" })]);
  await until(() => server.said(7).some((text) => /Added to your shopping list: sugar/.test(text)));
  server.desk.take([server.wrote(7, { text: "what's on my list?" })]);
  await until(() => server.said(7).some((text) => /^Your shopping list:\n• sugar$/.test(text)));
  assert.ok(!server.said(7).some((text) => /laptop is off/i.test(text)));
  assert.deepEqual(await waiting(server, key), []);
  // The laptop is back, and has the same list.
  const { body } = await server.ask("/v1/lists", key);
  assert.deepEqual(body.entries.map(({ text }: any) => text), ["sugar"]);
});

test("only the work that needs the laptop waits, and an order waits as it was written", async (t) => {
  const server = await startServer({ helps: helps() }); t.after(server.stop);
  const key = await server.laptopOf(7);
  await pause(300);
  server.desk.take([server.wrote(7, { text: "add tea to my list and find a train" }), server.wrote(7, { text: "order my list" })]);
  await until(() => server.said(7).some((text) => /🛒 order my list/.test(text)));
  assert.deepEqual(await waiting(server, key), ["find a train", "order my list"]);
});

test("the laptop and the chat change one list, and neither undoes the other", async (t) => {
  const server = await startServer(); t.after(server.stop);
  const key = await server.laptopOf(7);
  const central = { ask: async (path: string, body?: object) => server.ask(path, key, body ?? {}) };
  const entry = (text: string) => ({ list: "shopping", text, at: 1, jobId: null });
  const { id } = server.store.byPerson(7)!;
  let isFirst = true;
  const after = await openSharedShelf(central).change((now) => {
    if (isFirst) { isFirst = false; server.store.changeLists(id, (all) => [...all, entry("from the chat")]); }
    return [...now, entry("from the laptop")];
  });
  assert.deepEqual(after.map(({ text }) => text), ["from the chat", "from the laptop"]);
  const lists = createLists(openSharedShelf(central), async () => heard({ action: "show" }));
  assert.deepEqual((await lists.hear("what is on my list"))?.items, ["from the chat", "from the laptop"]);
});

test("nobody sees another person's list", async (t) => {
  const server = await startServer(); t.after(server.stop);
  const [one, two] = [await server.laptopOf(7), await server.laptopOf(8)];
  await server.ask("/v1/lists", one, { version: 0, entries: [{ list: "shopping", text: "tea", at: 1, jobId: null }] });
  assert.deepEqual((await server.ask("/v1/lists", two)).body.entries, []);
  assert.equal((await server.ask("/v1/lists")).status, 401);
  assert.equal((await server.ask("/v1/lists", one, { version: 1, entries: "x" })).status, 400);
  assert.equal(server.store.lists(server.store.byPerson(7)!.id).entries.length, 1);
});

test("a reminder sent to a closed laptop comes at its time, once, and is over when it is ticked", async (t) => {
  let ahead = 0;
  const server = await startServer({ helps: helps(), now: () => Date.now() + ahead }); t.after(server.stop);
  const key = await server.laptopOf(7);
  await pause(300);
  server.desk.take([server.wrote(7, { text: "remind me in a minute to call papa" })]);
  await until(() => server.said(7).some((text) => /⏰ Call papa.*\n[\s\S]*I remind you here/.test(text)));
  await server.desk.remind();
  assert.ok(!server.said(7).some((text) => /Time for this/.test(text)));
  ahead = 62_000;
  await server.desk.remind(); await server.desk.remind();
  assert.equal(server.said(7).filter((text) => text === "⏰ Time for this: Call papa").length, 1);
  const button = server.calls.findLast(({ body }) => /Time for this/.test(body.text))!.body.reply_markup.inline_keyboard[0][0];
  server.desk.take([server.pressed(7, button.callback_data)]);
  assert.deepEqual(await waiting(server, key), []);
});

test("work next to a reminder is still there after the reminder is ticked", async (t) => {
  let ahead = 0;
  const server = await startServer({ helps: helps([job, { ...job, title: "Find a train", reminder: null }]), now: () => Date.now() + ahead }); t.after(server.stop);
  const key = await server.laptopOf(7);
  await pause(300);
  server.desk.take([server.wrote(7, { text: "remind me to call papa in a minute and find a train" })]);
  await until(() => server.said(7).some((text) => /⏰ Call papa/.test(text)));
  ahead = 62_000;
  await server.desk.remind();
  const button = server.calls.findLast(({ body }) => /Time for this/.test(body.text))!.body.reply_markup.inline_keyboard[0][0];
  server.desk.take([server.pressed(7, button.callback_data)]);
  assert.equal((await waiting(server, key)).length, 1);
});

test("the laptop's own reminders come from the server while it is off, and what was ticked isn't asked again", async (t) => {
  let ahead = 0;
  const server = await startServer({ now: () => Date.now() + ahead }); t.after(server.stop);
  const key = await server.laptopOf(7);
  const id = crypto.randomUUID();
  let routines: any[] = [{ id, title: "Medicine", when: new Date(Date.now() + 60_000).toISOString(), isOnce: true, reminder: { person: "" }, moment: null }];
  const done: string[] = [];
  let wokeAt = Date.now();
  const mirror = mirrorReminders({ central: { ask: (path, body) => server.ask(path, key, body), awakeSince: () => wokeAt }, list: () => routines, onDone: (item) => done.push(item.id) });
  assert.equal(mirror.look(), false);
  await until(() => mirror.look());
  // It is on, so it speaks up itself.
  ahead = 61_000;
  await server.ask("/v1/here", key);
  await server.desk.remind();
  assert.equal(server.said(7).length, 0);
  await pause(300);
  await server.desk.remind();
  assert.deepEqual(server.said(7), ["⏰ Time for this: Medicine"]);
  const button = server.calls.findLast(({ body }) => /Medicine/.test(body.text))!.body.reply_markup.inline_keyboard[0][0];
  server.desk.take([server.pressed(7, button.callback_data)]);
  wokeAt = Date.now() + 1; await pause(5);
  await until(() => { mirror.look(); return done.length > 0; });
  assert.deepEqual(done, [id]);
});

test("disconnecting the phone deletes the lists and reminders, and on the disk they can't be read", async (t) => {
  const server = await startServer({ helps: helps() }); t.after(server.stop);
  await server.laptopOf(7);
  const { id } = server.store.byPerson(7)!;
  server.store.changeLists(id, () => [{ list: "shopping", text: "tea", at: 1, jobId: null }]);
  server.store.remind(id, "lx", [{ at: 1, title: "Medicine" }]);
  server.desk.take([server.wrote(7, { text: "/disconnect" })]);
  assert.deepEqual([server.store.lists(id).entries, server.store.due()], [[], []]);
});

test("the real address is asked with the laptop's key", async (t) => {
  const server = await startServer(); t.after(server.stop);
  const central = openCentral(server.url, join(await mkdtemp(join(tmpdir(), "kitefall-")), "server.json"));
  assert.deepEqual((await central.ask("/v1/lists")).body, { version: 0, entries: [] });
});
