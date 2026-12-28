import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createApi } from "../src/api.ts";
import { createDesk } from "../src/desk.ts";
import type { Helper } from "../src/helper.ts";
import { createLimit } from "../src/limits.ts";
import { createPresence } from "../src/presence.ts";
import { createSeal } from "../src/seal.ts";
import { openStore } from "../src/store.ts";
import { createTelegram } from "../src/telegram.ts";

export const TOKEN = `12345:${"a".repeat(35)}`;
export const SECRET = "s".repeat(40);
export type Call = { method: string; chat: number; body: Record<string, any> };
export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
export async function until(isTrue: () => unknown, ms = 4000) { for (const end = Date.now() + ms; Date.now() < end;) { if (isTrue()) return; await pause(5); } throw new Error(`Never happened: ${isTrue}`); }
const listen = async (server: ReturnType<typeof createServer>) => { await new Promise<void>((done) => { server.listen(0, "127.0.0.1", done); }); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`; };

/** Stands in for Telegram: remembers what the bot did, and hands out what people wrote. */
export async function pretendTelegram() {
  const calls: Call[] = [];
  const inbox: any[] = [];
  let [nextUpdate, nextMessage] = [100, 1000];
  const server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const path = request.url ?? "";
    if (path.startsWith("/file/")) { response.end(`bytes of ${path.split("/").slice(3).join("/")}`); return; }
    const type = request.headers["content-type"] ?? "";
    const data = Buffer.concat(parts);
    const body: any = type.startsWith("multipart") ? Object.fromEntries(await new Response(new Uint8Array(data), { headers: { "Content-Type": type } }).formData()) : JSON.parse(data.toString() || "{}");
    const method = path.split("/").at(-1) as string;
    const ok = (result: unknown) => { response.setHeader("Content-Type", "application/json"); response.end(JSON.stringify({ ok: true, result })); };
    if (method === "getUpdates") {
      for (let tries = 0; tries < 40 && !inbox.some((item) => item.update_id >= body.offset) && !response.destroyed; tries++) await pause(25);
      ok(inbox.filter((item) => item.update_id >= body.offset));
      return;
    }
    calls.push({ method, chat: Number(body.chat_id), body });
    if (method === "getMe") ok({ id: 12345, username: "pretend_bot" });
    else if (method === "getFile") ok({ file_path: `photos/${body.file_id}.jpg` });
    else ok(/^send(?!Chat)/.test(method) ? { message_id: nextMessage++ } : true);
  });
  const api = await listen(server);
  const wrote = (from: number, more: Record<string, unknown>, agoMs = 0) => ({ update_id: nextUpdate++, message: { message_id: nextMessage++, date: Math.floor((Date.now() - agoMs) / 1000), from: { id: from }, chat: { id: from, type: "private" }, ...more } });
  const pressed = (from: number, data: string, label = "Yes") => ({ update_id: nextUpdate++, callback_query: { id: `press${nextUpdate}`, from: { id: from }, data, message: { message_id: 9, chat: { id: from, type: "private" }, reply_markup: { inline_keyboard: [[{ text: label, callback_data: data }]] } } } });
  const said = (chat: number) => calls.filter((call) => call.chat === chat && /^(sendMessage|sendPhoto)$/.test(call.method)).map(({ body }) => String(body.text ?? body.caption));
  return { api, calls, inbox, wrote, pressed, said, stop: () => { server.close(); server.closeAllConnections(); } };
}

/** The whole server in this process, with short waits. */
export async function startServer({ file = ":memory:", now = Date.now, sends = createLimit(1000, 1), guesses = createLimit(1000, 1), newcomers = createLimit(1000, 1), quietMs = 250, graceMs = 80, helps = undefined as undefined | ((store: ReturnType<typeof openStore>) => Pick<Helper, "take">) } = {}) {
  const outside = await pretendTelegram();
  const seal = createSeal(SECRET);
  const store = openStore(file, seal, now);
  const telegram = createTelegram(TOKEN, outside.api);
  const presence = createPresence({ quietMs });
  const desk = createDesk({ store, telegram, presence, strangers: createLimit(1, 60_000), graceMs, gatherMs: 20, now, helper: helps?.(store) });
  const api = createApi({ store, seal, telegram, presence, desk, botName: "pretend_bot", limits: { newcomers, guesses, sends }, now });
  const url = await listen(api);
  const ask = async (path: string, key?: string, body: unknown = {}, more: Record<string, string> = {}) => {
    const isForm = body instanceof FormData;
    const response = await fetch(url + path, { method: "POST", headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(isForm ? {} : { "Content-Type": "application/json" }), ...more }, body: isForm ? body : JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  };
  /** A new laptop, connected to the phone of this person. */
  async function laptopOf(person: number) {
    const { body: { key } } = await ask("/v1/laptops");
    const { body: { code } } = await ask("/v1/link", key);
    desk.take([outside.wrote(person, { text: `/start ${code}` })]);
    const { body: { result } } = await ask("/bot/getUpdates", key);
    await ask("/bot/getUpdates", key, { done: result.at(-1).update_id + 1 });
    return key as string;
  }
  return { ...outside, store, presence, desk, url, ask, laptopOf, stop: () => { desk.stop(); presence.wakeAll(); api.close(); api.closeAllConnections(); outside.stop(); store.close(); } };
}
