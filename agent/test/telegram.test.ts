import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { asHtml, inPieces, openTelegram } from "../src/telegram.ts";

const TOKEN = `12345:${"a".repeat(35)}`;
const ME = 777;
const realFetch = globalThis.fetch;
let home = "";
before(async () => { home = await mkdtemp(join(tmpdir(), "kitefall-telegram-")); });
after(() => rm(home, { recursive: true, force: true }));
afterEach(() => { globalThis.fetch = realFetch; });

type Call = { method: string; body: Record<string, any> };
const ok = (result: unknown) => Response.json({ ok: true, result });
/** Stands in for Telegram. Each getUpdates takes the next batch. */
function pretendTelegram(batches: unknown[][] = [], answer: (call: Call) => Response | undefined = () => undefined) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, { body }: RequestInit = {}) => {
    const path = String(url);
    if (path.includes("/file/bot")) return new Response("bytes");
    const call = { method: path.split("/").at(-1) as string, body: body instanceof FormData ? Object.fromEntries(body) : JSON.parse(String(body ?? "{}")) };
    calls.push(call);
    const special = answer(call);
    if (special) return special;
    if (call.method === "getMe") return ok({ id: 12345, username: "my_kitefall_bot" });
    if (call.method === "getUpdates") return ok(batches.shift() ?? []);
    if (call.method === "getFile") return ok({ file_path: "photos/1.jpg", file_size: 5 });
    return ok({ message_id: 1 });
  }) as typeof fetch;
  return calls;
}
let nextUpdate = 1;
const nowInSeconds = () => Math.ceil(Date.now() / 1000);
const wrote = (more: Record<string, unknown>, from = ME) => ({ update_id: nextUpdate++, message: { message_id: 5, date: nowInSeconds(), from: { id: from }, chat: { id: from, type: "private" }, ...more } });
const pressed = (data: string, from = ME) => ({ update_id: nextUpdate++, callback_query: { id: "press", from: { id: from }, data, message: { message_id: 9, chat: { id: from, type: "private" }, reply_markup: { inline_keyboard: [[{ text: "Yes, go on", callback_data: data }]] } } } });
const paired = async (name: string) => {
  const file = join(home, name);
  pretendTelegram([[wrote({ text: "/start letmein" })]]);
  await (await openTelegram(TOKEN, file, { code: "letmein" })).poll();
  return file;
};

test("only whoever has the code becomes the owner, and it is remembered", async () => {
  const file = join(home, "pairing.json");
  const calls = pretendTelegram([[wrote({ text: "/start guess" }, 666), wrote({ text: "delete everything" }, 666)], [wrote({ text: "/start letmein" })], [wrote({ text: "status" }), wrote({ text: "hello" }, 666)]]);
  const line = await openTelegram(TOKEN, file, { code: "letmein" });
  assert.deepEqual(await line.poll(), []);
  assert.equal(calls.some(({ method }) => method === "sendMessage"), false, "a stranger hears nothing");
  assert.deepEqual(await line.poll(), []);
  assert.equal(calls.find(({ method }) => method === "sendMessage")?.body.chat_id, ME);
  assert.deepEqual((await line.poll()).map(({ text }) => text), ["status"]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await readFile(file, "utf8")).includes(TOKEN), false);

  pretendTelegram([[wrote({ text: "/status" }), wrote({ text: "/start letmein" }, 666), wrote({ text: "hi" }, 666)]]);
  assert.deepEqual((await (await openTelegram(TOKEN, file, { code: "letmein" })).poll()).map(({ text }) => text), ["status"], "the code is worth nothing after that");
});

test("another bot needs its own pairing", async () => {
  const file = await paired("other.json");
  pretendTelegram([[wrote({ text: "status" })]]);
  assert.deepEqual(await (await openTelegram(`999:${"b".repeat(35)}`, file)).poll(), []);
});

test("groups are ignored, even with the owner in them", async () => {
  const file = await paired("group.json");
  pretendTelegram([[wrote({ text: "status", chat: { id: -5, type: "group" } })]]);
  assert.deepEqual(await (await openTelegram(TOKEN, file)).poll(), []);
});

test("what was sent while Kitefall was off is kept, with the time it was sent", async () => {
  const file = await paired("old.json");
  const old = nowInSeconds() - 3600;
  const calls = pretendTelegram([[wrote({ text: "pay the bill", date: old }), wrote({ text: "now" })]]);
  const news = await (await openTelegram(TOKEN, file)).poll();
  assert.deepEqual(news.map(({ text }) => text), ["pay the bill", "now"]);
  assert.equal(news[0].sentAt, old * 1000);
  assert.equal(calls.some(({ method }) => method === "sendMessage"), false);
});

test("a message that was dealt with never comes again, even if Kitefall stops right after it", async () => {
  const file = await paired("again.json");
  const both = [wrote({ text: "one" }), wrote({ text: "two" })];
  pretendTelegram([both]);
  const [first] = await (await openTelegram(TOKEN, file)).poll();
  await first.settled?.();
  const calls = pretendTelegram([both.slice(1)]);
  assert.deepEqual((await (await openTelegram(TOKEN, file)).poll()).map(({ text }) => text), ["two"]);
  assert.equal(calls.find(({ method }) => method === "getUpdates")?.body.offset, both[1].update_id);
});

test("voice notes, photos and documents are fetched, and an album is one message", async () => {
  const file = await paired("media.json");
  pretendTelegram([[
    wrote({ voice: { file_id: "v", mime_type: "audio/ogg", file_size: 5 } }),
    wrote({ photo: [{ file_id: "small", file_size: 1 }, { file_id: "big", file_size: 5 }], caption: "fill this in", media_group_id: "g" }),
    wrote({ photo: [{ file_id: "second", file_size: 5 }], media_group_id: "g" }),
    wrote({ document: { file_id: "d", file_name: "Marks.xlsx", mime_type: "application/x", file_size: 5 } }),
    { update_id: nextUpdate++, message: { odd: true } },
  ]]);
  const [voice, album, sheet, ...others] = await (await openTelegram(TOKEN, file)).poll();
  assert.equal(others.length, 0);
  assert.deepEqual(await voice.voice(), { audio: Buffer.from("bytes"), type: "audio/ogg" });
  assert.equal(album.text, "fill this in");
  assert.deepEqual((await album.files()).map(({ name }) => name), ["Photo from my phone.jpg", "Photo from my phone.jpg"]);
  assert.deepEqual(await sheet.files(), [{ name: "Marks.xlsx", data: Buffer.from("bytes") }]);
});

test("a note and what was forwarded with it are one message, and everything else stays apart", async () => {
  const date = Math.floor(Date.now() / 1000) - 3600;
  const [papa, bill] = [{ forward_origin: { type: "user" } }, { photo: [{ file_id: "bill", file_size: 5 }] }];
  const heard = async (...items: Record<string, unknown>[]) => {
    const file = await paired("together.json");
    pretendTelegram([items.map((item) => wrote({ date, ...item }))]);
    const news = await (await openTelegram(TOKEN, file)).poll();
    return Promise.all(news.map(async ({ text, files }) => [text, (await files()).length]));
  };
  assert.deepEqual(await heard({ text: "pay this" }, { ...bill, ...papa }), [["pay this", 1]]);
  assert.deepEqual(await heard({ text: "do this" }, { text: "Call the gas man", ...papa }), [["do this\nCall the gas man", 0]]);
  assert.deepEqual(await heard({ text: "Pay it by Monday", ...papa }, { ...bill, ...papa }), [["Pay it by Monday", 1]]);
  assert.deepEqual(await heard({ text: "Buy milk", ...papa }, { text: "Call the gas man", ...papa }), [["Buy milk", 0], ["Call the gas man", 0]]);
  assert.deepEqual(await heard({ text: "pay this" }, { ...bill, date: date + 60 }), [["pay this", 0], ["", 1]], "a minute later is another message");
  assert.deepEqual(await heard({ text: "/status" }, bill), [["status", 0], ["", 1]]);
});

test("what somebody else wrote is kept apart from the user's own words", async () => {
  const date = Math.floor(Date.now() / 1000);
  const papa = { forward_origin: { type: "user" } };
  const file = await paired("own.json");
  pretendTelegram([[wrote({ date, text: "papa sent this" }), wrote({ date, text: "My name is Ramesh", ...papa }), wrote({ date: date + 9, text: "My name is Ramesh", ...papa }), wrote({ date: date + 20, text: "My name is Asha" })]]);
  const news = await (await openTelegram(TOKEN, file, { gatherMs: 1 })).poll();
  assert.deepEqual(news.map(({ own }) => own), ["papa sent this", "", undefined]);
});

test("a picture that arrives a moment after its note is waited for", async () => {
  const now = Math.floor(Date.now() / 1000);
  const file = await paired("moment.json");
  const note = wrote({ text: "pay this", date: now });
  const calls = pretendTelegram([[note], [note, wrote({ photo: [{ file_id: "bill", file_size: 5 }], date: now })]]);
  const news = await (await openTelegram(TOKEN, file, { gatherMs: 1 })).poll();
  assert.deepEqual([news.length, news[0].text, (await news[0].files()).length], [1, "pay this", 1]);
  assert.equal(calls.filter(({ method }) => method === "getUpdates")[1].body.offset, note.update_id, "a higher number would say that the note was dealt with");
});

test("a pressed button comes in with the question it belongs to", async () => {
  const file = await paired("press.json");
  const calls = pretendTelegram([[pressed("abc:yes"), pressed("abc:yes", 666)]]);
  const [press, ...others] = await (await openTelegram(TOKEN, file)).poll();
  assert.deepEqual([press.text, press.about, others.length], ["yes", "abc", 0]);
  assert.ok(calls.some(({ method }) => method === "answerCallbackQuery"));
  assert.deepEqual(calls.find(({ method }) => method === "editMessageReplyMarkup")?.body.reply_markup, { inline_keyboard: [[{ text: "✓ Yes, go on", callback_data: "-" }]] });
});

test("pictures carry short words, long ones follow, and the buttons come last", async () => {
  const line = await openTelegram(TOKEN, await paired("send.json"));
  const calls = pretendTelegram();
  const file = { data: Buffer.from("x"), type: "image/jpeg" } as const;
  const choices = { about: "abc", list: [{ label: "Yes", say: "yes" }] };
  await line.send("*Send it?*", { file, choices });
  await line.send("long ".repeat(400), { file, choices });
  await line.send("", { file: { data: Buffer.from("x"), type: "audio/mpeg" } });
  await line.sendDocument?.("Letter.pdf", Buffer.from("x"));
  assert.deepEqual(calls.map(({ method }) => method), ["sendPhoto", "sendPhoto", "sendMessage", "sendVoice", "sendDocument"]);
  assert.equal(calls[0].body.caption, "<b>Send it?</b>");
  assert.deepEqual(JSON.parse(calls[0].body.reply_markup), { inline_keyboard: [[{ text: "Yes", callback_data: "abc:yes" }]] });
  assert.equal(calls[1].body.reply_markup, undefined);
  assert.equal(calls[2].body.reply_markup.inline_keyboard[0][0].callback_data, "abc:yes");
  assert.equal(calls[4].body.document.name, "Letter.pdf");
});

test("it waits when Telegram asks for it, and an error never shows the token", async () => {
  const line = await openTelegram(TOKEN, await paired("errors.json"));
  let tries = 0;
  const calls = pretendTelegram([], () => (++tries === 1 ? Response.json({ ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 0 } }, { status: 429 }) : undefined));
  await line.send("hi");
  assert.equal(calls.length, 2);
  globalThis.fetch = (async (url: string) => { throw new TypeError(`fetch failed ${url}`); }) as typeof fetch;
  await assert.rejects(line.send("hi"), (cause: Error) => !JSON.stringify([cause.message, String(cause.cause), cause.stack]).includes(TOKEN));
  await assert.rejects(openTelegram("nonsense", join(home, "x.json")), /TELEGRAM_BOT_TOKEN/);
});

test("words become safe HTML, in pieces that fit", () => {
  assert.equal(asHtml("*A & B*\n1 < 2 * 3"), "<b>A &amp; B</b>\n1 &lt; 2 * 3");
  assert.equal(asHtml("https://a.example/?a=1&b=2"), "https://a.example/?a=1&amp;b=2");
  assert.equal(asHtml("*Order the list*\n_Ready, not paid yet_\nmy_file_name.pdf"), "<b>Order the list</b>\n<i>Ready, not paid yet</i>\nmy_file_name.pdf");
  const pieces = inPieces(`${"a".repeat(30)}\n${"b".repeat(30)}`, 40);
  assert.deepEqual(pieces, ["a".repeat(30), "b".repeat(30)]);
  assert.ok(inPieces("👍".repeat(50), 33).every((piece) => piece.length <= 33 && piece.isWellFormed()));
});

test("a page keeps its buttons when one is pressed, and is changed in place", async () => {
  const file = await paired("page.json");
  const calls = pretendTelegram([[pressed("page:job:1"), wrote({ text: "/together 25 my report" })]], ({ method }) => (method === "editMessageText" ? Response.json({ ok: false, description: "Bad Request: message is not modified" }, { status: 400 }) : method === "sendPhoto" ? Response.json({ ok: true, result: { message_id: 44 } }) : undefined));
  const line = await openTelegram(TOKEN, file);
  const [press, command] = await line.poll();
  assert.deepEqual([press.about, press.text, press.message], ["page", "job:1", 9]);
  assert.deepEqual([command.command, command.text], ["together", "together 25 my report"]);
  assert.equal(calls.some(({ method }) => method === "editMessageReplyMarkup"), false);
  const page = { text: "*Jobs* <b>", rows: [[{ label: "Menu", say: "menu" }], [{ label: "Older", say: "jobs:6" }]] };
  assert.equal(await line.board?.post(page), 1);
  await line.board?.change(9, page);
  assert.deepEqual(calls.find(({ method }) => method === "editMessageText")?.body.reply_markup, { inline_keyboard: [[{ text: "Menu", callback_data: "page:menu" }], [{ text: "Older", callback_data: "page:jobs:6" }]] });
  assert.equal(calls.find(({ method }) => method === "editMessageText")?.body.text, "<b>Jobs</b> &lt;b&gt;");
  assert.equal(await line.board?.postPicture(Buffer.from("x"), page), 44);
  await line.board?.changePicture(44, Buffer.from("y"), page);
  const swap = calls.find(({ method }) => method === "editMessageMedia")?.body;
  assert.equal(JSON.parse(swap?.media).media, "attach://picture");
  assert.ok(swap?.picture);
  assert.ok(calls.some(({ method, body }) => method === "setMyCommands" && body.commands.some(({ command }: { command: string }) => command === "jobs")));
});
