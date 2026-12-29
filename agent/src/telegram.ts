import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { Central } from "./central.ts";
import { type Board, type Extras, type Incoming, type Line, MAX_VOICE_BYTES, PAGE, type Page, nameFor, plainType } from "./line.ts";

const API = "https://api.telegram.org";
const MAX_TEXT = 4096;
const MAX_CAPTION = 1024;
/** Telegram lets a bot fetch files up to this size. */
const MAX_FILE_BYTES = 20_000_000;
/** How long Telegram holds a question for news before it says there is none. */
const LISTENS_S = 2;
/** The Kitefall server holds it longer, as it has many laptops to answer. */
const SERVER_LISTENS_S = 25;
const SERVER_FOLLOWS_MS = 2000;
/** The server takes smaller files than Telegram does. */
const SERVER_MAX_SENT_BYTES = 20_000_000;
const PAUSE_MS = 200;
const ASK_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const LONGEST_WAIT_S = 60;
const SECOND = 1000;
const OLD_BUTTON = "-";
const COMMANDS = Object.entries({
  menu: "Everything in one place", jobs: "Every job, and what can be done about it", left: "What needs you", later: "What is planned", together: "Work side by side, with a break at the end",
  stuck: "Get started on something", sky: "What you stopped putting off", you: "Your details, and what I learned", settings: "Voice, daily reminder and weekly goal",
  status: "See how your jobs are going", stop: "Stop the jobs you sent from here", help: "What you can send",
}).map(([command, description]) => ({ command, description }));
/** Room for the marks around words, which count too. */
const MAX_PAGE = 3900;

const person = z.object({ id: z.number() });
const chat = z.object({ id: z.number(), type: z.string() });
const media = z.object({ file_id: z.string(), file_name: z.string().optional(), mime_type: z.string().optional(), file_size: z.number().optional() });
type Media = z.infer<typeof media>;
const message = z.object({
  date: z.number(), from: person, chat, text: z.string().optional(), caption: z.string().optional(), media_group_id: z.string().optional(),
  voice: media.optional(), audio: media.optional(), document: media.optional(), photo: z.array(media).optional(),
  forward_origin: z.unknown().optional(),
});
type Message = z.infer<typeof message>;
type Received = { id: number; item: Message };
/** What is sent in one go has almost the same time. Its parts may still arrive one after the other. */
const IN_ONE_GO_S = 2;
const GATHER_MS = 450;
const hasFile = ({ photo, document }: Message) => Boolean(photo ?? document);
/** Voice notes and commands always stand alone. */
const standsAlone = ({ voice, audio, text }: Message) => Boolean(voice ?? audio) || Boolean(text?.startsWith("/"));
/** A picture that is forwarded with a note arrives as two messages, and makes no sense without it. */
function goesWith(before: readonly Message[], item: Message): boolean {
  const last = before.at(-1);
  if (!last) return false;
  if (item.media_group_id !== undefined && last.media_group_id === item.media_group_id) return true;
  if (item.date - last.date > IN_ONE_GO_S || standsAlone(last) || standsAlone(item)) return false;
  const isOwnNote = before.length === 1 && last.text !== undefined && !last.forward_origin;
  if (isOwnNote) return Boolean(item.forward_origin) || hasFile(item);
  return Boolean(last.forward_origin && item.forward_origin) && [last, item].some((one) => hasFile(one) && !one.caption);
}
const button = z.object({ text: z.string(), callback_data: z.string().optional() });
const press = z.object({
  id: z.string(), from: person, data: z.string(),
  message: z.object({ message_id: z.number(), chat, reply_markup: z.object({ inline_keyboard: z.array(z.array(button)) }).optional() }),
});
/** One update that is written differently must not cost the others, so each is read by itself later. */
const updates = z.array(z.looseObject({ update_id: z.number() }));
const answered = z.object({ ok: z.boolean(), result: z.unknown().optional(), description: z.string().optional(), parameters: z.object({ retry_after: z.number().optional() }).optional() });
const sentMessage = z.object({ message_id: z.number() });
const owned = z.object({ bot: z.string(), owner: z.number(), /** The first message that was not dealt with yet. */ next: z.number().default(0) });
type Owned = z.infer<typeof owned>;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
/** Kitefall writes *bold* the way WhatsApp does. Telegram wants HTML. */
export const asHtml = (text: string) => escaped(text).replace(/(?<![\p{L}\p{N}*])\*(\S(?:[^*\n]*\S)?)\*(?![\p{L}\p{N}*])/gu, "<b>$1</b>").replace(/^_(\S(?:[^_\n]*\S)?)_$/gm, "<i>$1</i>");

const shorten = (text: string, most: number) => (text.length > most ? `${inPieces(text, most - 1)[0]}…` : text);

/** Cuts a long text at the ends of lines where it can, and never through the middle of an emoji. */
export function inPieces(text: string, most = MAX_TEXT): string[] {
  if (text.length <= most) return [text];
  const line = text.lastIndexOf("\n", most);
  const isHalf = /[\uD800-\uDBFF]/.test(text[most - 1]);
  const end = line > 0 ? line : isHalf ? most - 1 : most;
  return [text.slice(0, end), ...inPieces(text.slice(line > 0 ? end + 1 : end), most)];
}

/** Who may give this bot work and how far their messages were read, from an earlier start. */
async function readOwner(file: string, bot: string): Promise<Owned | null> {
  const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return null; throw cause; });
  if (text === null) return null;
  const saved = owned.parse(JSON.parse(text));
  return saved.bot === bot ? saved : null;
}
async function saveOwner(file: string, saved: Owned) {
  await writeFile(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
  await rename(`${file}.new`, file);
}

/**
 * Talks to one person through a Telegram bot. This laptop asks for new messages, so nothing on it can be reached from outside.
 * `through` is the token of the user's own bot, or the Kitefall server, which speaks the same language and keeps messages while
 * the laptop is off. The owner is whoever first sends the code that is shown on this laptop. Everybody else is ignored.
 */
export async function openTelegram(through: string | Central, ownerFile: string, { code = randomBytes(8).toString("hex"), now = Date.now, gatherMs = GATHER_MS } = {}): Promise<Line> {
  const server = typeof through === "string" ? null : through;
  const token = typeof through === "string" ? through : "";
  if (!server && !/^\d+:[\w-]{30,}$/.test(token)) throw new Error("TELEGRAM_BOT_TOKEN in .env is not a bot token. Copy the whole line that @BotFather gave you.");
  const [methods, fileStore] = server ? [`${server.url}/bot`, `${server.url}/file`] : [`${API}/bot${token}`, `${API}/file/bot${token}`];
  const service = server ? "The Kitefall server" : "Telegram";
  const bot = server ? server.url : token.split(":")[0];
  const saved = await readOwner(ownerFile, bot);
  let owner = saved?.owner ?? null;
  const startedAt = now();
  let isGreeted = false;
  let next = saved?.next ?? 0;
  /** Messages that were not dealt with yet. */
  let open: ReadonlySet<number> = new Set();
  let turn: Promise<void> = Promise.resolve();

  /** The address holds the token, so the error of a failed request is never passed on. */
  async function reach(address: string, options: RequestInit): Promise<Response> {
    const own = server ? await server.headers() : {};
    try { return await fetch(address, { ...options, headers: { ...options.headers, ...own } }); }
    catch (cause) { throw new Error(cause instanceof Error && cause.name === "TimeoutError" ? `${service} took too long to answer` : `There is no connection to ${server ? "the Kitefall server" : service}`); }
  }

  async function call(method: string, body: object = {}, isAgain = false, signal?: AbortSignal): Promise<unknown> {
    const isUpload = body instanceof FormData;
    const limit = AbortSignal.timeout(isUpload ? UPLOAD_TIMEOUT_MS : ASK_TIMEOUT_MS + (server ? SERVER_LISTENS_S * SECOND : 0));
    const response = await reach(`${methods}/${method}`, {
      method: "POST", ...(isUpload ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([limit, signal]) : limit,
    });
    const { data } = answered.safeParse(await response.json().catch(() => null));
    if (data?.ok) return data.result;
    const wait = data?.parameters?.retry_after;
    if (wait !== undefined && wait <= LONGEST_WAIT_S && !isAgain) { await pause(wait * SECOND); return call(method, body, true, signal); }
    if (server && (response.status === 401 || response.status === 403)) {
      // It was disconnected from the phone, so the next look shows a new link.
      if (response.status === 401) server.forget();
      isGreeted = false;
      owner = null;
      throw new Error("This laptop is not connected to a phone any more");
    }
    if (!server && (response.status === 401 || response.status === 404)) throw new Error("Telegram doesn't know this bot. Check TELEGRAM_BOT_TOKEN in .env");
    throw new Error(`${service} returned ${response.status}: ${data?.description ?? "no reason"}`);
  }
  /** For what is nice to have. The job goes on without it. */
  const tryCall = (method: string, body: object) => void call(method, body).catch((cause) => console.warn(`${method} did not work:`, cause.message));

  async function load({ file_id: id, file_size: size = 0 }: Media, most: number): Promise<Buffer> {
    if (size > most) throw new Error("That file is too big");
    const { file_path: path } = z.object({ file_path: z.string() }).parse(await call("getFile", { file_id: id }));
    const response = await reach(`${fileStore}/${path}`, { signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`${service} returned ${response.status} for a file`);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > most) throw new Error("That file is too big");
    return data;
  }

  /** The largest size of a photo is the last one. */
  function filesOf({ photo, document }: Message): { name: string; file: Media }[] {
    const picture = photo?.at(-1);
    if (picture) return [{ name: nameFor("image/jpeg") as string, file: picture }];
    const name = document && (document.file_name ?? nameFor(document.mime_type ?? ""));
    return document && name ? [{ name, file: document }] : [];
  }

  /** Everything before this one was dealt with, so it need not come again after a restart. */
  const done = () => Math.min(next, ...open);
  async function settle(received: readonly Received[]) {
    const settled = received.map(({ id }) => id);
    open = new Set([...open].filter((id) => !settled.includes(id)));
    if (owner !== null) await saveOwner(ownerFile, { bot, owner, next: done() });
  }

  function toIncoming(received: readonly Received[]): Incoming {
    const album = received.map(({ item }) => item);
    const recording = album[0].voice ?? album[0].audio;
    const files = album.flatMap(filesOf);
    const command = /^\/(\w+)/.exec(album[0].text ?? "")?.[1].toLowerCase();
    const wordsOf = (items: readonly Message[]) => items.map(({ text, caption }) => text ?? caption ?? "").filter(Boolean).join("\n").trim();
    const written = album.filter(({ forward_origin }) => !forward_origin);
    return {
      // "/status" from the menu is the same as the word.
      text: wordsOf(album).replace(/^\/(?=\p{L})/u, ""), ...(written.length < album.length ? { own: wordsOf(written) } : {}),
      sentAt: album[0].date * SECOND, settled: () => settle(received), ...(command ? { command } : {}), ...(files.length > 0 ? { hasFiles: true } : {}),
      voice: async () => (recording ? { audio: await load(recording, MAX_VOICE_BYTES), type: plainType(recording.mime_type ?? "audio/ogg") } : null),
      files: () => Promise.all(files.map(async ({ name, file }) => ({ name, data: await load(file, MAX_FILE_BYTES) }))),
    };
  }

  async function pair(item: Message) {
    // The server checked the code itself, and takes it out.
    if (item.text?.trim().replace(/^\/start\s+/, "") !== (server ? "/start" : code)) return;
    await saveOwner(ownerFile, { bot, owner: item.from.id, next });
    owner = item.from.id;
    console.log("Telegram: this chat is yours now. Nobody else can use the bot.");
    await send("*Kitefall is connected to your laptop.*\nSend a job as text, a voice note, a photo or a file. Results come back here, and nothing final happens without your yes.\n\nSend /menu for everything else.");
  }

  function takePress({ id, data, message: { message_id: messageId, chat: { id: chatId }, reply_markup: markup } }: z.infer<typeof press>): Incoming[] {
    tryCall("answerCallbackQuery", { callback_query_id: id });
    const [, about, say] = /^([^:]+):(.+)$/s.exec(data) ?? [];
    if (!about) return [];
    const pressed: Incoming = { text: say, about, message: messageId, sentAt: now(), voice: async () => null, files: async () => [] };
    // The buttons of a page stay, as the page itself changes.
    if (about === PAGE) return [pressed];
    // The buttons turn into the answer, so it can be seen later and not be pressed twice.
    const label = markup?.inline_keyboard.flat().find((item) => item.callback_data === data)?.text ?? say;
    tryCall("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [[{ text: `✓ ${label}`, callback_data: OLD_BUTTON }]] } });
    return [pressed];
  }

  const tellLink = (username: string, secret: string) => console.log(`Telegram: to make @${username} yours, open https://t.me/${username}?start=${secret} and press Start.\n          On another phone, send @${username} this message: ${server ? "/start " : ""}${secret}`);
  async function greetServer(central: Central) {
    const { bot: username, person: known, code: secret } = await central.link();
    owner = known;
    isGreeted = true;
    central.start();
    if (secret) tellLink(username, secret);
    else { tryCall("setMyCommands", { commands: COMMANDS }); console.log(`Telegram: @${username} is listening to you, also while this laptop is off.`); }
  }
  async function greet() {
    if (server) { await greetServer(server); return; }
    const { username } = z.object({ username: z.string() }).parse(await call("getMe"));
    isGreeted = true;
    tryCall("setMyCommands", { commands: COMMANDS });
    if (owner === null) tellLink(username, code);
    else console.log(`Telegram: @${username} is listening to you.`);
  }

  /** The server holds the question until there is news. After a sleep it is asked again, as the old connection is dead. */
  async function askServer(central: Central, timeout: number, from: number): Promise<unknown> {
    const renewed = central.renewed();
    try { return await call("getUpdates", { offset: from, done: Math.min(done(), from), timeout, isConnected: owner !== null }, false, renewed); }
    catch (cause) { if (renewed.aborted) return []; throw cause; }
  }
  /** Asking from a number on says that everything before it was dealt with. */
  async function receive(isWaiting: boolean, from = next) {
    const news = updates.parse(server
      ? await askServer(server, isWaiting ? SERVER_LISTENS_S : 0, from)
      : await call("getUpdates", { offset: from, timeout: isWaiting ? LISTENS_S : 0, allowed_updates: ["message", "callback_query"] }));
    const fresh = news.filter(({ update_id: id }) => id >= next);
    next = Math.max(next, ...fresh.map(({ update_id: id }) => id + 1));
    return fresh;
  }
  /** Something was sent just now, so the picture that belongs to it may be a moment behind. */
  function mayGoOn(update: unknown): boolean {
    const { data: item } = message.safeParse(update);
    return owner !== null && item?.from.id === owner && !standsAlone(item) && now() - item.date * SECOND < (IN_ONE_GO_S + 1) * SECOND;
  }
  async function poll(): Promise<Incoming[]> {
    if (!isGreeted) await greet();
    const first = await receive(true);
    const isMore = mayGoOn(first.at(-1)?.message);
    if (isMore) await new Promise((done) => setTimeout(done, gatherMs));
    // What came first is not dealt with yet, so it is asked for again, and is not lost if this fails.
    const news = isMore ? [...first, ...await receive(false, first[0].update_id).catch(() => [])] : first;
    let albums: readonly (readonly Received[])[] = [];
    let presses: readonly Incoming[] = [];
    for (const update of news) {
      const { data: pressed } = press.safeParse(update.callback_query);
      if (pressed && owner !== null && pressed.from.id === owner) presses = [...presses, ...takePress(pressed)];
      const { data: item } = message.safeParse(update.message);
      if (!item || item.chat.type !== "private") continue;
      if (owner === null) { await pair(item); continue; }
      if (item.from.id !== owner) continue;
      if (/^\/start\b/.test(item.text ?? "")) continue;
      const last = albums.at(-1);
      const isPart = goesWith(last?.map((one) => one.item) ?? [], item);
      const received = { id: update.update_id, item };
      open = new Set([...open, update.update_id]);
      albums = isPart && last ? [...albums.slice(0, -1), [...last, received]] : [...albums, [received]];
    }
    if (albums.length > 0) tryCall("sendChatAction", { chat_id: owner, action: "typing" });
    return [...presses, ...albums.map(toIncoming)];
  }

  async function upload(method: string, field: string, data: Buffer, name: string, more: Record<string, string>) {
    const form = new FormData();
    for (const [key, value] of Object.entries({ chat_id: String(owner), ...more })) form.set(key, value);
    form.set(field, new Blob([new Uint8Array(data)]), name);
    return call(method, form);
  }
  const markupOf = ({ rows }: Page) => ({ inline_keyboard: rows.map((row) => row.map(({ label, say }) => ({ text: label, callback_data: `${PAGE}:${say}` }))) });
  const pageOf = (page: Page) => ({ chat_id: owner, text: asHtml(shorten(page.text, MAX_PAGE)), parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: markupOf(page) });
  const numberOf = (sent: unknown) => sentMessage.safeParse(sent).data?.message_id ?? null;
  const board: Board = {
    post: (page) => inTurn(async () => (owner === null ? null : numberOf(await call("sendMessage", pageOf(page))))),
    change: (message, page) => inTurn(async () => { if (owner !== null) await change("editMessageText", { message_id: message, ...pageOf(page) }); }),
    postPicture: (data, page) => inTurn(async () => (owner === null ? null : numberOf(await upload("sendPhoto", "photo", data, "picture.jpg", { caption: asHtml(shorten(page.text, MAX_CAPTION)), parse_mode: "HTML", reply_markup: JSON.stringify(markupOf(page)) })))),
    changePicture: (message, data, page) => inTurn(async () => {
      if (owner === null) return;
      const media = { type: "photo", media: "attach://picture", caption: asHtml(shorten(page.text, MAX_CAPTION)), parse_mode: "HTML" };
      await upload("editMessageMedia", "picture", data, "picture.jpg", { message_id: String(message), media: JSON.stringify(media), reply_markup: JSON.stringify(markupOf(page)) });
    }),
  };
  /** Telegram calls it a mistake to change nothing. */
  const change = (method: string, body: object) => call(method, body).catch((cause) => { if (!/not modified/.test(cause.message)) throw cause; });

  async function deliver(text: string, { file, choices }: Extras) {
    if (owner === null) return;
    const markup = choices && { inline_keyboard: [choices.list.map(({ label, say }) => ({ text: label, callback_data: `${choices.about}:${say}` }))] };
    const isCaption = file?.type === "image/jpeg" && text.length <= MAX_CAPTION;
    if (file?.type === "image/jpeg") await upload("sendPhoto", "photo", file.data, "picture.jpg", isCaption ? { caption: asHtml(text), parse_mode: "HTML", ...(markup ? { reply_markup: JSON.stringify(markup) } : {}) } : {});
    if (file?.type === "audio/mpeg") await upload("sendVoice", "voice", file.data, "voice.mp3", {});
    if (isCaption || !text) return;
    const pieces = inPieces(text);
    for (const [index, piece] of pieces.entries()) {
      await call("sendMessage", { chat_id: owner, text: asHtml(piece), parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(markup && index === pieces.length - 1 ? { reply_markup: markup } : {}) });
    }
  }
  /** One after the other, so they arrive in the order they were written. */
  function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const sent = turn.then(work);
    turn = sent.then(() => {}).catch(() => { /* Whoever sent it hears about it. */ });
    return sent;
  }
  const send = (text: string, extras: Extras = {}) => inTurn(() => deliver(text, extras));

  return {
    name: "Telegram", pauseMs: PAUSE_MS, poll, send, board, awakeSince: server ? server.awakeSince : () => startedAt, ...(server ? { followsEveryMs: SERVER_FOLLOWS_MS, maxDocumentBytes: SERVER_MAX_SENT_BYTES } : {}),
    sendDocument: (name, data) => inTurn(async () => { if (owner !== null) await upload("sendDocument", "document", data, name, {}); }),
    stop: () => server?.stop(),
  };
}
