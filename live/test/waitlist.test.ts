import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { openWaitlist, tellInTelegram } from "../src/waitlist.ts";

async function newFile(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), "waitlist-"));
  t.after(() => rm(folder, { recursive: true }));
  return join(folder, "kept", "waitlist.json");
}

test("everyone is kept once, also when they ask at the same moment, and the owner hears of each", async (t) => {
  const file = await newFile(t);
  const told: string[] = [];
  const list = await openWaitlist(file, { tell: async (text) => { told.push(text); } });
  assert.deepEqual(await Promise.all([list.add("asha@example.com", "my electricity bill"), list.add("ravi@example.com", ""), list.add("Asha@Example.com", "")]), [true, true, true]);
  await list.tellAll();
  assert.equal(told.length, 2);
  assert.match(told[0], /asha@example\.com\nWould hand over first: my electricity bill\n/);
  assert.equal(JSON.parse(await readFile(file, "utf8")).length, 2);
  assert.equal((await stat(file)).mode & 0o077, 0, "only the service can read it");
});

test("nobody is lost when the owner can't be told, not even after a restart", async (t) => {
  const file = await newFile(t);
  t.mock.method(console, "warn", () => undefined);
  const silent = await openWaitlist(file);
  await silent.add("asha@example.com", "");
  await silent.tellAll();
  const failing = await openWaitlist(file, { tell: async () => { throw new Error("Telegram returned 502"); } });
  await failing.tellAll();
  const told: string[] = [];
  const list = await openWaitlist(file, { tell: async (text) => { told.push(text); } });
  await list.tellAll();
  await list.tellAll();
  assert.equal(told.length, 1);
});

test("a message goes to the one chat, and a mistake never shows the token", async (t) => {
  const asked: { url: string; body: any }[] = [];
  let status = 200;
  const telegram = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    asked.push({ url: request.url!, body: JSON.parse(body) });
    response.writeHead(status).end("{}");
  });
  await new Promise<void>((done) => telegram.listen(0, "127.0.0.1", done));
  t.after(() => { telegram.closeAllConnections(); telegram.close(); });
  const tell = tellInTelegram("12:secret", "77", `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`);
  await tell("Hello <b>");
  assert.equal(asked[0].url, "/bot12:secret/sendMessage");
  assert.deepEqual([asked[0].body.chat_id, asked[0].body.text, "parse_mode" in asked[0].body], ["77", "Hello <b>", false]);
  status = 403;
  await assert.rejects(tell("Again"), (cause: Error) => cause.message === "Telegram returned 403");
});
