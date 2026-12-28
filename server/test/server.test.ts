import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { createLimit } from "../src/limits.ts";
import { createSeal } from "../src/seal.ts";
import { openStore } from "../src/store.ts";
import { SECRET, pause, startServer, until } from "./help.ts";

const [ANU, RAVI, STRANGER] = [71, 72, 73];
const DAY = 24 * 60 * 60_000;
const start = async (t: TestContext, options = {}) => { const server = await startServer(options); t.after(server.stop); return server; };
const texts = (result: any[]) => result.map(({ message }) => message?.text);

test("a message goes only to the laptop of whoever wrote it, at once", async (t) => {
  // A busy computer may answer late here, and that is not what this looks at.
  const { ask, desk, wrote, laptopOf, said } = await start(t, { graceMs: 2000, quietMs: 2000 });
  const [anu, ravi] = [await laptopOf(ANU), await laptopOf(RAVI)];
  const waits = [ask("/bot/getUpdates", anu, { timeout: 1, isConnected: true }), ask("/bot/getUpdates", ravi, { timeout: 0.2, isConnected: true })];
  await pause(30);
  const sent = Date.now();
  desk.take([wrote(ANU, { text: "Pay the bill" }), wrote(STRANGER, { text: "Hello" })]);
  assert.deepEqual(texts((await waits[0]).body.result), ["Pay the bill"]);
  assert.ok(Date.now() - sent < 150);
  await ask("/v1/here", anu);
  assert.deepEqual((await waits[1]).body.result, []);
  await until(() => said(STRANGER).length);
  assert.match(said(STRANGER)[0], /Install Kitefall/);
  assert.deepEqual([said(ANU), said(RAVI)], [[], []], "a laptop that is on answers for itself");
});

test("while the laptop is off, the chat lists what waits, and one thing can be taken off", async (t) => {
  const { ask, desk, wrote, pressed, laptopOf, said, calls } = await start(t);
  const anu = await laptopOf(ANU);
  await pause(260);
  const news = [wrote(ANU, { text: "Pay the <electricity> bill" }), wrote(ANU, { voice: { file_id: "v", duration: 12 } }), wrote(ANU, { photo: [{ file_id: "p" }], media_group_id: "g", caption: "Fill this" }), wrote(ANU, { photo: [{ file_id: "q" }], media_group_id: "g" }), wrote(ANU, { text: "/menu" })];
  desk.take(news);
  await until(() => said(ANU).length);
  assert.match(said(ANU)[0], /laptop is off.*\n1\. Pay the &lt;electricity&gt; bill\n2\. Voice note, 0:12\n3\. 2 files, Photo: Fill this\n\n/);
  desk.take([pressed(ANU, `drop:${news[2].update_id}`), pressed(RAVI, `drop:${news[0].update_id}`)]);
  await until(() => said(ANU).length === 2 && calls.some(({ method }) => method === "deleteMessage"));
  assert.doesNotMatch(said(ANU)[1], /Photo/);

  const { body: { result } } = await ask("/bot/getUpdates", anu, { isConnected: true });
  assert.deepEqual(result.map(({ message }: any) => message.text ?? "voice"), ["Pay the <electricity> bill", "voice"], "a menu from back then means nothing now");
  await until(() => calls.filter(({ method }) => method === "deleteMessage").length === 2);
});

test("a laptop whose lid was just closed counts as off when it doesn't come for a message", async (t) => {
  const { ask, desk, wrote, laptopOf, said, presence, store } = await start(t, { quietMs: 5000 });
  const anu = await laptopOf(ANU);
  assert.equal(presence.isHere(store.byPerson(ANU)!.id), true);
  desk.take([wrote(ANU, { text: "Mummy ko call karna hai yaad dilana" })]);
  await until(() => said(ANU).length);
  assert.match(said(ANU)[0], /Laptop band hai/, "in the language they wrote in");
  assert.equal((await ask("/bot/getUpdates", anu)).body.result.length, 1);

  // Its question is still held, on a connection that nobody listens to any more.
  void ask("/bot/getUpdates", anu, { offset: 1_000_000, timeout: 5, isConnected: true });
  await pause(30);
  desk.take([wrote(ANU, { text: "And pay the electricity bill" })]);
  await until(() => said(ANU).length === 2);
  assert.match(said(ANU)[1], /1\. Mummy ko.*\n2\. And pay/);
});

test("a message comes again until the laptop says that it was dealt with", async (t) => {
  const { ask, desk, wrote, laptopOf } = await start(t);
  const anu = await laptopOf(ANU);
  const [one, two] = [wrote(ANU, { text: "one" }), wrote(ANU, { text: "two" })];
  desk.take([one, two]);
  desk.take([one, two]);
  assert.deepEqual(texts((await ask("/bot/getUpdates", anu)).body.result), ["one", "two"], "never twice, even if Telegram repeats itself");
  assert.deepEqual((await ask("/bot/getUpdates", anu, { offset: two.update_id + 1, done: two.update_id })).body.result, []);
  assert.deepEqual(texts((await ask("/bot/getUpdates", anu)).body.result), ["two"], "as after a crash");
});

test("a laptop reaches only its own user's chat, and only in ways that can't reach others", async (t) => {
  const { ask, laptopOf, calls } = await start(t);
  const anu = await laptopOf(ANU);
  const before = calls.length;
  await ask("/bot/sendMessage", anu, { chat_id: RAVI, text: "Hi", parse_mode: "HTML", reply_parameters: { chat_id: RAVI, message_id: 5 }, business_connection_id: "x" });
  assert.deepEqual(calls[before].body, { chat_id: ANU, text: "Hi", parse_mode: "HTML" });
  for (const method of ["forwardMessage", "copyMessage", "getChat", "setWebhook", "deleteWebhook", "logOut", "deleteMessage", "toString"]) assert.equal((await ask(`/bot/${method}`, anu, { chat_id: RAVI, from_chat_id: RAVI, message_id: 5 })).status, 400, method);
  const form = new FormData();
  form.set("chat_id", String(RAVI)); form.set("caption", "Look"); form.set("photo", new Blob(["jpg"]), "p.jpg"); form.set("reply_parameters", "{}");
  assert.equal((await ask("/bot/sendPhoto", anu, form)).status, 200);
  assert.deepEqual([calls.at(-1)!.chat, Object.keys(calls.at(-1)!.body).sort()], [ANU, ["caption", "chat_id", "photo"]]);
  const link = new FormData();
  link.set("photo", "somebody-elses-file");
  assert.equal((await ask("/bot/sendPhoto", anu, link)).status, 400);
  await ask("/bot/setMyCommands", anu, { commands: [{ command: "menu", description: "All" }], scope: { type: "default" } });
  assert.deepEqual([calls.at(-1)!.body.scope, calls.at(-1)!.body.commands.length], [{ type: "chat", chat_id: ANU }, 2]);
});

test("a file's place is hidden, and worth nothing to another laptop", async (t) => {
  const { ask, laptopOf, url } = await start(t);
  const [anu, ravi] = [await laptopOf(ANU), await laptopOf(RAVI)];
  const { body: { result: { file_path: path } } } = await ask("/bot/getFile", anu, { file_id: "f1" });
  assert.doesNotMatch(path, /photos/);
  const fetchAs = (key: string, name: string) => fetch(`${url}/file/${name}`, { headers: { Authorization: `Bearer ${key}` } });
  assert.match(await (await fetchAs(anu, path)).text(), /photos\/f1\.jpg/);
  for (const [key, name] of [[ravi, path], [anu, "photos/f1.jpg"], [anu, `${path.slice(0, -3)}AAA`]]) assert.equal((await fetchAs(key, name)).status, 404);
});

test("a link works once, a new laptop takes over what waits, and disconnecting deletes it", async (t) => {
  const { ask, desk, wrote, laptopOf, store, said } = await start(t);
  const { body: { key } } = await ask("/v1/laptops");
  const { body: { code } } = await ask("/v1/link", key);
  assert.equal((await ask("/bot/sendMessage", key, { text: "x" })).status, 403);
  desk.take([wrote(STRANGER, { text: "/start not-the-right-code" }), wrote(ANU, { text: `/start ${code}` }), wrote(RAVI, { text: `/start ${code}` })]);
  assert.deepEqual([store.byPerson(ANU)?.person, store.byPerson(RAVI), store.byPerson(STRANGER)], [ANU, null, null]);
  assert.deepEqual((await ask("/v1/link", key)).body, { bot: "pretend_bot", person: ANU });

  desk.take([wrote(ANU, { text: "Still to do" })]);
  const second = await laptopOf(ANU);
  assert.equal((await ask("/bot/getUpdates", key)).status, 401);
  await until(() => said(ANU).some((text) => /another laptop/.test(text)));
  desk.take([wrote(ANU, { text: "Later" })]);
  const held = ask("/bot/getUpdates", second, { offset: 1_000_000, timeout: 2, isConnected: true });
  await pause(20);
  desk.take([wrote(ANU, { text: "/disconnect" })]);
  assert.equal((await held).status, 403);
  assert.deepEqual((await ask("/bot/getUpdates", second)).body.result, []);
});

test("an answer to a question waits for the laptop, but a menu button doesn't", async (t) => {
  const { ask, desk, pressed, laptopOf, calls } = await start(t);
  const anu = await laptopOf(ANU);
  await pause(260);
  desk.take([pressed(ANU, "page:home"), pressed(ANU, "a1b2c3d4e5f6:yes", "Yes, go ahead")]);
  await until(() => calls.filter(({ method }) => method === "answerCallbackQuery").length === 2 && calls.some(({ body }) => /Your answer: Yes, go ahead/.test(body.text)));
  assert.deepEqual((await ask("/bot/getUpdates", anu)).body.result.map(({ callback_query: { data } }: any) => data), ["a1b2c3d4e5f6:yes"]);
});

test("nobody can flood it", async (t) => {
  const { ask, desk, wrote, laptopOf, said, store } = await start(t, { newcomers: createLimit(2, 60_000), guesses: createLimit(1, 60_000), sends: createLimit(1, 60_000) });
  const anu = await laptopOf(ANU);
  assert.equal((await ask("/bot/sendMessage", anu, { text: "1" })).status, 200);
  const { status, body } = await ask("/bot/sendMessage", anu, { text: "2" });
  assert.deepEqual([status, body.parameters], [429, { retry_after: 60 }]);
  assert.deepEqual([(await ask("/v1/here", "x".repeat(43))).status, (await ask("/v1/here", "y".repeat(43))).status], [401, 429]);
  assert.equal((await ask("/v1/here", anu)).status, 200, "a right key still works from there");
  assert.deepEqual([(await ask("/v1/laptops", undefined, {}, { "X-Forwarded-For": "9.9.9.9, 1.1.1.1" })).status, (await ask("/v1/laptops")).status, (await ask("/v1/laptops")).status], [201, 201, 429]);
  assert.equal((await ask("/bot/sendMessage", anu, { text: "x".repeat(200_000) }).catch(() => ({ status: 413 }))).status, 413);
  desk.take(Array.from({ length: 103 }, (_, index) => wrote(ANU, { text: `Job number ${index}` })));
  assert.equal(store.count(store.byPerson(ANU)!.id), 100);
  await until(() => said(ANU).some((text) => /didn’t keep/.test(text)));
});

test("large files go through one at a time, so the memory of a small machine is enough", async (t) => {
  const { ask, laptopOf, calls } = await start(t);
  const anu = await laptopOf(ANU);
  const form = (bytes: number) => { const made = new FormData(); made.set("document", new Blob([new Uint8Array(bytes)]), "a.pdf"); return made; };
  const answers = await Promise.all([ask("/bot/sendDocument", anu, form(15_000_000)), ask("/bot/sendDocument", anu, form(15_000_000))]);
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 429]);
  assert.equal((await ask("/bot/sendDocument", anu, form(15_000_000))).status, 200, "there is room again");
  assert.equal(calls.filter(({ method }) => method === "sendDocument").length, 2);
  assert.equal((await ask("/bot/sendDocument", anu, form(25_000_000)).catch(() => ({ status: 413 }))).status, 413);
});

test("on the disk, messages and keys can't be read, and old ones go away", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-server-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, "test.db");
  let time = Date.now();
  const store = openStore(file, createSeal(SECRET), () => time);
  const key = store.addLaptop();
  store.addLaptop();
  const id = store.byKey(key)!.id;
  const code = store.newCode(id);
  store.connect(code, ANU);
  store.keep(id, { id: 5, sentAt: time, update: { message: { text: "The PIN of the locker" } } });
  store.setNext(6);
  store.close();
  const bytes = (await readFile(file)).toString("latin1");
  for (const secret of ["locker", key, code]) assert.equal(bytes.includes(secret), false);

  const again = openStore(file, createSeal(SECRET), () => time);
  assert.deepEqual([again.next(), again.kept(id)[0].update.message.text], [6, "The PIN of the locker"]);
  time += 15 * DAY;
  assert.deepEqual(again.sweep(), [{ person: ANU, count: 1 }]);
  assert.deepEqual([again.count(id), again.byKey(key)?.person], [0, ANU]);
  again.close();
  const other = openStore(file, createSeal("t".repeat(40)));
  other.keep(id, { id: 7, sentAt: 0, update: {} });
  assert.throws(() => createSeal(SECRET).open(createSeal("t".repeat(40)).close({})), "another secret opens nothing");
  other.close();
});

test("a visit that is over leaves nothing behind, and its phone hears so once", async (t) => {
  const { ask, desk, wrote, laptopOf, said, store } = await start(t);
  const [anu, ravi] = [await laptopOf(ANU), await laptopOf(RAVI)];
  desk.take([wrote(ANU, { text: "Find a train" })]);
  const id = store.byPerson(ANU)!.id;
  assert.equal((await ask("/v1/forget", anu)).status, 200);
  assert.deepEqual([store.byPerson(ANU), store.count(id)], [null, 0]);
  assert.match(said(ANU).at(-1)!, /everything it held is erased/);
  assert.equal((await ask("/v1/forget", anu)).status, 401, "its key opens nothing any more");
  assert.equal((await ask("/v1/here", ravi)).status, 200, "nobody else notices");
});
