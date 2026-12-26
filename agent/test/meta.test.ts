import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, test } from "node:test";
import { isSigned, openMeta, readMeta } from "../src/meta.ts";

const SECRET = "app-secret";
const account = { token: "token", appId: "app", appSecret: SECRET, accountId: "account", numberId: "number", own: "+919000000001" };
const realFetch = globalThis.fetch;
const meta = openMeta(account, { waitMs: 1, gapMs: 1 });
let server: Server;
let base = "";
before(async () => {
  server = createServer((request, response) => { meta.door.handle(request, response).catch(() => response.writeHead(400).end()); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${meta.door.path}`;
});
after(() => server.close());
afterEach(() => { globalThis.fetch = realFetch; });

const nowInSeconds = () => String(Math.ceil(Date.now() / 1000));
const news = (messages: unknown[], number = "number") => JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "account", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: number }, messages } }] }] });
const sign = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const bring = (body: string, signature = sign(body)) => realFetch(base, { method: "POST", body, headers: { "X-Hub-Signature-256": signature } });
const text = (id: string, body: string, more = {}) => ({ id, from: "919000000001", timestamp: nowInSeconds(), type: "text", text: { body }, ...more });

/** Stands in for Meta, and keeps what it was sent. */
function pretendMeta(answer: (url: string) => Response = () => Response.json({ success: true })) {
  const calls: { url: string; key: string; body: Record<string, any> }[] = [];
  globalThis.fetch = (async (url: string, { body, headers }: RequestInit) => {
    calls.push({ url: String(url), key: (headers as Record<string, string>).Authorization, body: body ? JSON.parse(String(body)) : {} });
    return answer(String(url));
  }) as typeof fetch;
  return calls;
}

test("a signed message from the user's own phone comes in, once", async () => {
  const body = news([text("a", " Compare 3 laptops ")]);
  assert.equal((await bring(body)).status, 200);
  assert.equal((await bring(body)).status, 200, "Meta repeats messages, and that is fine");
  const [message, ...others] = await meta.line.poll();
  assert.equal(message.text, "Compare 3 laptops");
  assert.equal(others.length, 0);
  assert.deepEqual([await message.voice(), await message.files()], [null, []]);
  assert.deepEqual(await meta.line.poll(), []);
});

test("nobody else gets in", async () => {
  const body = news([text("b", "delete everything")]);
  assert.equal((await bring(body, sign(body, "guess"))).status, 403);
  assert.equal((await bring(body, "")).status, 403);
  assert.equal((await bring(body.replace("everything", "nothing"), sign(body))).status, 403);
  await bring(news([text("c", "from a stranger", { from: "919000000002" }), text("d", "from yesterday", { timestamp: String(Math.floor(Date.now() / 1000) - 86_400) }), { id: "odd" }]));
  await bring(news([text("e", "to another number")], "other"));
  await bring(JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "number" }, statuses: [{ id: "f", status: "read" }] } }] }] }));
  assert.deepEqual(await meta.line.poll(), []);
  assert.equal(isSigned(Buffer.from("x"), undefined, SECRET), false);
});

test("a number written with a plus is the same number", async () => {
  await bring(news([text("plus", "status", { from: "+919000000001" })]));
  assert.deepEqual((await meta.line.poll()).map((message) => message.text), ["status"]);
});

test("a message that is left alone says why, without repeating it", async (context) => {
  const warn = context.mock.method(console, "warn", () => {});
  await bring(news([text("w", "my secret", { from: undefined, from_user_id: "IN.1" }), text("x", "my secret", { from: "919000000002" }), { id: "y", odd: "my secret" }]));
  const said = warn.mock.calls.map((call) => String(call.arguments[0]));
  assert.deepEqual(await meta.line.poll(), []);
  assert.match(said[0], /which number/);
  assert.match(said[1], /KITEFALL_PHONE/);
  assert.match(said[2], /can't read \(id, odd\)/);
  assert.doesNotMatch(said.join(), /secret|9000000002|IN\.1/);
});

test("a reply that never arrived is not kept quiet", async (context) => {
  const error = context.mock.method(console, "error", () => {});
  const statuses = [{ id: "f", status: "delivered" }, { id: "f", status: "failed", errors: [{ code: 131042, title: "Payment issue", error_data: { details: "No payment method" } }] }];
  await bring(JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "number" }, statuses } }] }] }));
  assert.deepEqual(error.mock.calls.map((call) => call.arguments[0]), ["WhatsApp could not deliver a reply: 131042 No payment method"]);
});

test("the door only opens for whoever knows the password", async () => {
  assert.equal((await realFetch(`${base}?hub.mode=subscribe&hub.challenge=42&hub.verify_token=guess`)).status, 403);
  const calls = pretendMeta();
  await meta.connect("https://here.example");
  const [{ url, key, body }, second] = calls;
  assert.match(url, /\/app\/subscriptions$/);
  assert.equal(key, `Bearer app|${SECRET}`);
  assert.deepEqual([body.callback_url, body.fields], [`https://here.example${meta.door.path}`, "messages"]);
  assert.match(second.url, /\/account\/subscribed_apps$/);
  const knock = await realFetch(`${base}?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${body.verify_token}`);
  assert.deepEqual([knock.status, await knock.text()], [200, "42"]);
});

test("it keeps trying until Meta can find the laptop", async () => {
  let tries = 0;
  const calls = pretendMeta(() => (++tries < 3 ? new Response("not found", { status: 400 }) : Response.json({ success: true })));
  await meta.connect("https://here.example");
  assert.equal(calls.length, 4);
});

test("voice notes, photos and documents are fetched with the token", async () => {
  const from = { from: "919000000001", timestamp: nowInSeconds() };
  await bring(news([
    { ...from, id: "g", type: "audio", audio: { id: "voice", mime_type: "audio/ogg; codecs=opus", voice: true } },
    { ...from, id: "h", type: "image", image: { id: "photo", mime_type: "image/jpeg", caption: "fill this in" } },
    { ...from, id: "i", type: "document", document: { id: "sheet", mime_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", filename: "Marks.xlsx" } },
  ]));
  const [voice, photo, sheet] = await meta.line.poll();
  const calls = pretendMeta((url) => (url.startsWith("https://media.example") ? new Response("bytes") : Response.json({ url: "https://media.example/1", file_size: "5" })));
  assert.deepEqual(await voice.voice(), { audio: Buffer.from("bytes"), type: "audio/ogg" });
  assert.deepEqual([photo.text, await photo.voice(), await photo.files()], ["fill this in", null, [{ name: "Photo from my phone.jpg", data: Buffer.from("bytes") }]]);
  assert.equal((await sheet.files())[0].name, "Marks.xlsx");
  assert.ok(calls.every(({ key }) => key === "Bearer token"));
  pretendMeta(() => Response.json({ url: "https://media.example/1", file_size: "900000000" }));
  await assert.rejects(photo.files(), /too big/);
});

test("answers go out in order, as text, a picture with words, or a voice", async () => {
  const calls = pretendMeta();
  await Promise.all([meta.line.send("Done"), meta.line.send("Your form", "https://x.example/1.jpg"), meta.line.send("", "https://x.example/2.mp3"), meta.line.send("w".repeat(2000), "https://x.example/3.jpg")]);
  assert.deepEqual(calls.map(({ body }) => body.type), ["text", "image", "audio", "image", "text"]);
  assert.deepEqual([calls[0].body.text.body, calls[1].body.image, calls[2].body.audio, calls[3].body.image], ["Done", { link: "https://x.example/1.jpg", caption: "Your form" }, { link: "https://x.example/2.mp3" }, { link: "https://x.example/3.jpg" }]);
  assert.ok(calls.every(({ body }) => body.to === account.own));
  pretendMeta(() => new Response("outside the window", { status: 400 }));
  await assert.rejects(meta.line.send("late"), /outside the window/);
});

test("half a setup is named, and none at all is fine", () => {
  assert.equal(readMeta({ KITEFALL_PHONE: "+919000000001" }), null);
  assert.throws(() => readMeta({ WHATSAPP_TOKEN: "x", WHATSAPP_APP_ID: "x" }), /WHATSAPP_APP_SECRET, WHATSAPP_ACCOUNT_ID, WHATSAPP_NUMBER_ID, KITEFALL_PHONE/);
});
