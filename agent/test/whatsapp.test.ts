import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { shortName } from "../src/share.ts";
import { openHandled, openLine, readAccount } from "../src/twilio.ts";
import { withLinks } from "../src/whatsapp.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-whatsapp-")); });
after(() => rm(folder, { recursive: true, force: true }));

const OWN = "+919000000001";
const account = { sid: "AC1", token: "secret", own: OWN };
type Sent = { sid: string; body: string; from?: string; media?: string[]; direction?: string; /** Twilio lists the message before its photo is there. */ isEarly?: boolean };
/** Stands in for Twilio, with the newest message first as there. */
function pretendTwilio(inbox: Sent[]) {
  const posts: Record<string, string>[] = [];
  globalThis.fetch = (async (url: string, { method, body }: RequestInit = {}) => {
    const path = String(url);
    if (method === "POST") { posts.push(Object.fromEntries(body as URLSearchParams)); return Response.json({ sid: "SM" }); }
    const media = /Messages\/(\w+)\/Media(?:\.json|\/(\d+))$/.exec(path);
    if (media?.[2]) return new Response(`bytes of ${media[1]}`);
    if (media) return Response.json({ media_list: (inbox.find(({ sid, isEarly }) => sid === media[1] && !isEarly)?.media ?? []).map((type, index) => ({ sid: `${index}`, content_type: type })) });
    return Response.json({ messages: inbox.map(({ sid, body, from = `whatsapp:${OWN}`, media: types = [], direction = "inbound" }) => ({ sid, body, from, direction, num_media: `${types.length}`, date_sent: new Date().toUTCString(), date_created: new Date().toUTCString() })).reverse() });
  }) as typeof fetch;
  return posts;
}

test("nothing old starts work, and what comes later comes in once and in order", async () => {
  const inbox: Sent[] = [{ sid: "a", body: "long ago" }];
  pretendTwilio(inbox);
  const line = openLine(account, openHandled(join(folder, "one.json"), "AC1"));
  assert.deepEqual(await line.poll(), []);
  inbox.push({ sid: "b", body: "join calm-tree" }, { sid: "c", body: " first " }, { sid: "d", body: "second" }, { sid: "e", body: "hello", from: "whatsapp:+4400000000" }, { sid: "f", body: "own answer", direction: "outbound-api" });
  assert.deepEqual((await line.poll()).map(({ text }) => text), ["first", "second"], "only theirs, and not the word that opens the sandbox");
  assert.deepEqual(await line.poll(), []);
});

test("what is sent while the laptop is off is there when it is back, and what was dealt with is not", async () => {
  const inbox: Sent[] = [];
  pretendTwilio(inbox);
  const file = join(folder, "two.json");
  const line = openLine(account, openHandled(file, "AC1"));
  await line.poll();
  inbox.push({ sid: "a", body: "done with" }, { sid: "b", body: "cut off in the middle" });
  const [first] = await line.poll();
  await first.settled?.();
  inbox.push({ sid: "c", body: "sent while it was off" });
  const later = openLine(account, openHandled(file, "AC1"));
  assert.deepEqual((await later.poll()).map(({ text }) => text), ["cut off in the middle", "sent while it was off"]);
  assert.deepEqual(await openLine({ ...account, sid: "AC2" }, openHandled(file, "AC2")).poll(), [], "another account starts fresh");
});

test("a photo is a file, and a voice note is not", async () => {
  const inbox: Sent[] = [];
  pretendTwilio(inbox);
  const line = openLine(account);
  await line.poll();
  inbox.push({ sid: "a", body: "", media: ["image/jpeg"] }, { sid: "b", body: "", media: ["audio/ogg; codecs=opus"] });
  const [photo, voice] = await line.poll();
  assert.deepEqual([photo.hasFiles, await photo.voice()], [true, null]);
  assert.deepEqual((await photo.files()).map(({ name, data }) => [name, `${data}`]), [["Photo from my phone.jpg", "bytes of a"]]);
  assert.deepEqual([voice.hasFiles, (await voice.voice())?.type, await voice.files()], [false, "audio/ogg", []]);
});

test("a photo that Twilio doesn't have yet is waited for, and the words after it wait too", async () => {
  const inbox: Sent[] = [];
  pretendTwilio(inbox);
  const line = openLine(account);
  await line.poll();
  inbox.push({ sid: "a", body: "before" }, { sid: "b", body: "", media: ["image/jpeg"], isEarly: true }, { sid: "c", body: "is this paid?" });
  assert.deepEqual((await line.poll()).map(({ text }) => text), ["before"]);
  assert.deepEqual(await line.poll(), []);
  inbox[1].isEarly = false;
  assert.deepEqual((await line.poll()).map(({ text, hasFiles }) => [text, hasFiles]), [["", true], ["is this paid?", false]]);
  assert.deepEqual(await line.poll(), []);
});

test("a voice note that is listed as an empty message at first is waited for, and not answered", async () => {
  const inbox: Sent[] = [];
  pretendTwilio(inbox);
  const line = openLine(account);
  await line.poll();
  inbox.push({ sid: "a", body: "" });
  assert.deepEqual(await line.poll(), []);
  inbox[0].media = ["audio/ogg"];
  const [voice] = await line.poll();
  assert.equal(`${(await voice.voice())?.audio}`, "bytes of a");
  assert.deepEqual(await line.poll(), []);
});

test("a long result keeps its picture and all of its text, and a PDF goes through a link", async () => {
  const sent: [string, string | undefined][] = [];
  const put: [string, string | undefined][] = [];
  let isUp = true;
  const share = { stop: () => {}, put: (_: Buffer, type: string, name?: string) => { put.push([type, name]); return isUp ? `https://x/${name ?? "picture"}` : null; } };
  const line = withLinks({ poll: async () => [], takesDocuments: true, send: async (text, link) => { sent.push([text, link]); } }, share);
  const long = Array.from({ length: 60 }, (_, index) => `Line ${index} with some more words in it, so that it gets long`).join("\n");
  await line.send(long, { file: { data: Buffer.from("x"), type: "image/jpeg" } });
  assert.equal(sent[0][1], "https://x/picture");
  assert.ok(sent.length > 2 && sent.every(([text]) => text.length <= 1500) && sent[0][0].length <= 1000);
  assert.equal(sent.map(([text]) => text).join("\n"), long);
  await line.sendDocument?.("Receipt.pdf", Buffer.from("x"));
  assert.deepEqual([sent.at(-1), put.at(-1)], [["", "https://x/Receipt.pdf"], ["application/pdf", "Receipt.pdf"]]);
  await assert.rejects(async () => line.sendDocument?.("notes.md", Buffer.from("x")), /doesn't take \.md/);
  isUp = false;
  await assert.rejects(async () => line.sendDocument?.("Receipt.pdf", Buffer.from("x")), /no link/);
  await line.send("Short", { file: { data: Buffer.from("x"), type: "image/jpeg" } });
  assert.deepEqual(sent.at(-1), ["Short", undefined], "without a link the words still go out");
});

test("a file gets a name that WhatsApp can show", () => {
  assert.equal(shortName("1042.pdf"), "1042.pdf");
  assert.equal(shortName("Leave letter for Monday (final).docx"), "Leave-letter-fo.docx");
  assert.equal(shortName("बिल.pdf"), "file.pdf");
  assert.equal(shortName('a"b\r\n.pdf'), "a-b.pdf");
});

test("the settings have to be complete", () => {
  assert.equal(readAccount({}), null);
  assert.throws(() => readAccount({ TWILIO_ACCOUNT_SID: "AC1" }), /TWILIO_AUTH_TOKEN/);
});
