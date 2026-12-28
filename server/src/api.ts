import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { entries } from "../../agent/src/lists.ts";
import type { Desk } from "./desk.ts";
import { MOST_TIMES } from "./helper.ts";
import type { Limit } from "./limits.ts";
import type { Presence } from "./presence.ts";
import { isAllowed, limitTo } from "./rules.ts";
import type { Seal } from "./seal.ts";
import type { Laptop, Store } from "./store.ts";
import type { Telegram } from "./telegram.ts";

const MAX_WORDS_BYTES = 100_000;
/** The laptop knows this number too, and doesn't try larger files. */
const MAX_UPLOAD_BYTES = 21_000_000;
/** All files on their way through at one time. Each is in memory about four times, and the machine is small. */
const MOST_IN_MEMORY_BYTES = 25_000_000;
const FILE_WORKS_MS = 10 * 60_000;
const LONGEST_HOLD_S = 30;

const asked = z.object({ offset: z.number().int().default(0), done: z.number().int().default(0), timeout: z.number().min(0).max(LONGEST_HOLD_S).default(0), isConnected: z.boolean().default(false) });
const listsGiven = z.object({ version: z.number().int().min(0), entries });
const MOST_REMINDERS = 100;
const remindersGiven = z.object({ items: z.array(z.object({ id: z.uuid(), title: z.string().min(1).max(200), times: z.array(z.number().int()).max(MOST_TIMES) })).max(MOST_REMINDERS) });
const commands = z.array(z.object({ command: z.string().max(32), description: z.string().max(256) })).max(90);
export const DISCONNECT = { command: "disconnect", description: "Disconnect your laptop and delete what waits" };
const FORGOTTEN = "Your visit is over, and everything it held is erased. To carry on from here, install Kitefall on your laptop and connect this chat again.";
const ticket = z.object({ laptop: z.string(), path: z.string(), until: z.number() });

class Refused extends Error {
  readonly status: number;
  readonly waitS: number | undefined;
  constructor(status: number, why: string, waitS?: number) { super(why); this.status = status; this.waitS = waitS; }
}
export type Limits = { /** New laptops from one address. */ newcomers: Limit; /** Wrong keys from one address. */ guesses: Limit; /** What one laptop sends. */ sends: Limit };
type Options = { store: Store; seal: Seal; telegram: Telegram; presence: Presence; desk: Pick<Desk, "hideNote">; botName: string; limits: Limits; now?: () => number };

/** Only Caddy on this machine may say whose request it passes on, and it writes the real address last. */
function addressOf(request: IncomingMessage): string {
  const near = request.socket.remoteAddress ?? "";
  const passedOn = request.headers["x-forwarded-for"];
  return /^(::1|(::ffff:)?127\.)/.test(near) && passedOn ? String(passedOn).split(",").at(-1)!.trim() : near;
}

async function readBody(request: IncomingMessage, most: number): Promise<Buffer> {
  if (Number(request.headers["content-length"] ?? 0) > most) throw new Refused(413, "Too big");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > most) throw new Refused(413, "Too big");
    parts.push(part);
  }
  return Buffer.concat(parts);
}
async function readJson(request: IncomingMessage): Promise<unknown> {
  const text = (await readBody(request, MAX_WORDS_BYTES)).toString("utf8");
  try { return text ? JSON.parse(text) : {}; } catch { throw new Refused(400, "Not JSON"); }
}
function reply(response: ServerResponse, status: number, value: object, waitS?: number) {
  if (response.headersSent || response.destroyed) return;
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...(waitS ? { "Retry-After": String(waitS) } : {}) });
  response.end(JSON.stringify(value));
}

/** What laptops talk to. For them it looks like Telegram, but each one reaches only its own user's chat. */
export function createApi({ store, seal, telegram, presence, desk, botName, limits, now = Date.now }: Options) {
  let inMemory = 0;

  function whoIs(request: IncomingMessage): Laptop {
    const key = /^Bearer ([\w-]{20,100})$/.exec(request.headers.authorization ?? "")?.[1];
    const laptop = key ? store.byKey(key) : null;
    if (laptop) return laptop;
    const waitS = limits.guesses.take(addressOf(request));
    throw waitS ? new Refused(429, "Too many wrong keys", waitS) : new Refused(401, "This laptop isn't known here");
  }

  /** Holds the question until there is news, so a message is on the laptop at once. */
  async function getUpdates(laptop: Laptop, given: unknown, response: ServerResponse): Promise<object> {
    const { data } = asked.safeParse(given);
    if (!data) throw new Refused(400, "Bad request");
    if (laptop.person === null && data.isConnected) throw new Refused(403, "Not connected to a phone");
    if (laptop.person === null) store.keepCode(laptop.id);
    store.forgetBefore(laptop.id, data.done);
    if (laptop.note !== null) void desk.hideNote(laptop.id);
    const news = store.kept(laptop.id, data.offset);
    if (news.length > 0 || data.timeout === 0) return news.map(({ update }) => update);
    const gone = new AbortController();
    const end = () => { gone.abort(); presence.left(laptop.id); };
    response.once("close", end);
    await presence.hold(laptop.id, data.timeout * 1000, gone.signal);
    response.off("close", end);
    // This says nothing about the laptop, as the connection of a closed one looks open for a long time.
    // It may have been taken from its user while it waited.
    if (data.isConnected && store.byId(laptop.id)?.person == null) throw new Refused(403, "Not connected to a phone");
    return store.kept(laptop.id, data.offset).map(({ update }) => update);
  }

  async function readUpload(request: IncomingMessage): Promise<FormData> {
    const body = await readBody(request, MAX_UPLOAD_BYTES);
    return new Response(new Uint8Array(body), { headers: { "Content-Type": request.headers["content-type"] ?? "" } }).formData().catch(() => { throw new Refused(400, "Not a form"); });
  }
  /** A file holds its place until Telegram has it. */
  async function passUpload(laptop: Laptop, method: string, request: IncomingMessage, response: ServerResponse) {
    const size = Number(request.headers["content-length"] ?? MAX_UPLOAD_BYTES);
    if (size > MAX_UPLOAD_BYTES) throw new Refused(413, "Too big");
    if (inMemory + size > MOST_IN_MEMORY_BYTES) throw new Refused(429, "Busy", 3);
    inMemory += size;
    try { await pass(laptop, method, await readUpload(request), response); }
    finally { inMemory -= size; }
  }

  async function pass(laptop: Laptop, method: string, given: object, response: ServerResponse) {
    if (laptop.person === null) throw new Refused(403, "Not connected to a phone");
    const waitS = limits.sends.take(laptop.id);
    if (waitS) throw new Refused(429, "Too many at once", waitS);
    const body = method === "answerCallbackQuery" ? z.object({ callback_query_id: z.string().max(100) }).safeParse(given).data
      : method === "getFile" ? z.object({ file_id: z.string().max(300) }).safeParse(given).data
      : method === "setMyCommands" ? { commands: [...commands.safeParse((given as any).commands).data ?? [], DISCONNECT], scope: { type: "chat", chat_id: laptop.person } }
      : isAllowed(method) ? limitTo(laptop.person, method, given) : null;
    if (!body) throw new Refused(400, "Not allowed");
    const { status, answer } = await telegram.ask(method, body);
    if (method !== "getFile" || !answer.ok) { reply(response, status, answer); return; }
    // Telegram numbers its files, so a laptop never sees the real path and could not guess another one.
    const { file_path: path } = z.object({ file_path: z.string() }).parse(answer.result);
    reply(response, 200, { ok: true, result: { file_path: seal.close({ laptop: laptop.id, path, until: now() + FILE_WORKS_MS }).toString("base64url") } });
  }

  async function sendFile(laptop: Laptop, name: string, response: ServerResponse) {
    const open = () => { try { return ticket.parse(seal.open(Buffer.from(name, "base64url"))); } catch { throw new Refused(404, "No such file"); } };
    const { laptop: owner, path, until } = open();
    if (owner !== laptop.id || until < now()) throw new Refused(404, "No such file");
    const file = await telegram.file(path);
    if (!file.ok || !file.body) throw new Refused(502, "Telegram didn't send the file");
    response.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" });
    await pipeline(Readable.fromWeb(file.body as any), response);
  }

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const path = (request.url ?? "").split("?")[0];
    if (request.method === "GET" && path === "/health") { reply(response, 200, { ok: true }); return; }
    if (request.method === "POST" && path === "/v1/laptops") {
      const waitS = limits.newcomers.take(addressOf(request));
      if (waitS) throw new Refused(429, "Too many new laptops", waitS);
      reply(response, 201, { key: store.addLaptop() });
      return;
    }
    const laptop = whoIs(request);
    presence.seen(laptop.id);
    if (request.method === "GET" && path.startsWith("/file/")) { await sendFile(laptop, path.slice("/file/".length), response); return; }
    if (request.method !== "POST") throw new Refused(404, "Nothing here");
    if (path === "/v1/here") { reply(response, 200, { ok: true }); return; }
    if (path === "/v1/link") { reply(response, 200, { bot: botName, person: laptop.person, ...(laptop.person === null ? { code: store.newCode(laptop.id) } : {}) }); return; }
    if (path === "/v1/forget") { await forget(laptop); reply(response, 200, { ok: true }); return; }
    if (path === "/v1/lists") { await shareLists(laptop, await readJson(request), response); return; }
    if (path === "/v1/reminders") {
      const { data } = remindersGiven.safeParse(await readJson(request));
      if (!data) throw new Refused(400, "Bad request");
      reply(response, 200, { done: store.mirror(laptop.id, data.items) });
      return;
    }
    const method = /^\/bot\/(\w+)$/.exec(path)?.[1];
    if (!method) throw new Refused(404, "Nothing here");
    if (request.headers["content-type"]?.startsWith("multipart/form-data")) { await passUpload(laptop, method, request, response); return; }
    const given = await readJson(request);
    if (method === "getUpdates") { reply(response, 200, { ok: true, result: await getUpdates(laptop, given, response) }); return; }
    await pass(laptop, method, given && typeof given === "object" ? given : {}, response);
  }

  /** Gives the lists, or takes changed ones. If the chat changed them meanwhile, the laptop gets the newer ones and tries again. */
  async function shareLists(laptop: Laptop, given: unknown, response: ServerResponse) {
    const { data } = listsGiven.safeParse(given);
    if (!data && given && typeof given === "object" && Object.keys(given).length > 0) throw new Refused(400, "Bad request");
    const isSaved = data ? store.saveLists(laptop.id, data.version, data.entries) : true;
    reply(response, isSaved ? 200 : 409, store.lists(laptop.id));
  }

  /** Someone's try-out on the website is over. If they wrote from their phone, they hear that nothing is left. */
  async function forget({ id, person }: Laptop) {
    store.forget(id);
    if (person !== null) await telegram.call("sendMessage", { chat_id: person, text: FORGOTTEN }).catch((cause) => console.warn("Nobody heard that a laptop is gone:", cause.message));
  }

  return createServer((request, response) => {
    answer(request, response).catch((cause) => {
      const { status, waitS } = cause instanceof Refused ? cause : { status: 502, waitS: undefined };
      if (!(cause instanceof Refused) && !response.destroyed) console.error("A request failed:", cause.message);
      if (response.headersSent) { response.destroy(); return; }
      if (status === 413) response.setHeader("Connection", "close");
      reply(response, status, { ok: false, description: cause instanceof Refused ? cause.message : "Something went wrong here", ...(waitS ? { parameters: { retry_after: waitS } } : {}) }, waitS);
    });
  });
}
