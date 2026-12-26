import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { type Door, type Incoming, type LinkLine, MAX_VOICE_BYTES, nameFor, plainType, readOwnNumber } from "./line.ts";

const API = "https://graph.facebook.com/v27.0";
const MAX_BODY = 4096;
const MAX_CAPTION = 1024;
const MAX_NEWS_BYTES = 3_000_000;
const MAX_FILE_BYTES = 25_000_000;
/** Meta repeats what it couldn't deliver, so a message can come twice. */
const REMEMBERED = 500;
const SECOND = 1000;
/** A new address takes some seconds to become known. Whoever asks for it too early is told "not found" for a whole minute. */
const FIRST_WAIT_MS = 15_000;
const CONNECT_GAP_MS = 20_000;
const CONNECT_TRIES = 10;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Account = { token: string; appId: string; appSecret: string; accountId: string; numberId: string; own: string };
const NEEDED = ["WHATSAPP_TOKEN", "WHATSAPP_APP_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_ACCOUNT_ID", "WHATSAPP_NUMBER_ID"] as const;

/** The settings of Meta's WhatsApp API from .env, or null if there are none. */
export function readMeta(env: NodeJS.ProcessEnv): Account | null {
  if (NEEDED.every((name) => !env[name])) return null;
  const missing = [...NEEDED, "KITEFALL_PHONE"].filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`WhatsApp also needs ${missing.join(", ")} in .env`);
  const [token, appId, appSecret, accountId, numberId] = NEEDED.map((name) => env[name] as string);
  return { token, appId, appSecret, accountId, numberId, own: readOwnNumber(env.KITEFALL_PHONE as string) };
}

const media = z.object({ id: z.string(), mime_type: z.string(), caption: z.string().optional(), filename: z.string().optional() });
const message = z.object({ id: z.string(), from: z.string().optional(), timestamp: z.coerce.number(), text: z.object({ body: z.string() }).optional(), audio: media.optional(), image: media.optional(), document: media.optional() });
type Message = z.infer<typeof message>;
/** One message that is written differently must not cost the others, so each is read by itself later. */
const news = z.object({ entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({ metadata: z.object({ phone_number_id: z.string() }).optional(), messages: z.array(z.unknown()).optional(), statuses: z.array(z.unknown()).optional() }) })) })) });
/** Meta says yes to every reply at first, and only tells later that one could not be delivered. */
const failure = z.object({ status: z.literal("failed"), errors: z.array(z.object({ code: z.number(), title: z.string().optional(), message: z.string().optional(), error_data: z.object({ details: z.string().optional() }).optional() })).default([]) });

/** True only for what Meta itself sent: nobody else knows the secret that signs it. */
export function isSigned(body: Buffer, header: string | undefined, secret: string): boolean {
  const given = Buffer.from(/^sha256=([0-9a-f]{64})$/.exec(header ?? "")?.[1] ?? "", "hex");
  const right = createHmac("sha256", secret).update(body).digest();
  return given.length === right.length && timingSafeEqual(given, right);
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > MAX_NEWS_BYTES) throw new Error("too long");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Talks to one phone number through Meta's own WhatsApp API. Meta brings new messages to the door, and only signed ones get in. */
export function openMeta({ token, appId, appSecret, accountId, numberId, own }: Account, { waitMs = FIRST_WAIT_MS, gapMs = CONNECT_GAP_MS, now = Date.now } = {}) {
  const startedAt = Math.floor(now() / SECOND) * SECOND;
  const password = randomBytes(24).toString("hex");
  let inbox: readonly Incoming[] = [];
  let seen: readonly string[] = [];
  let turn: Promise<void> = Promise.resolve();

  async function ask(url: string, options: RequestInit = {}, key = token): Promise<Response> {
    const response = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`WhatsApp returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    return response;
  }
  const post = (path: string, body: unknown, key?: string) => ask(`${API}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, key);

  async function load(id: string, most: number): Promise<Buffer> {
    const { url, file_size: size } = z.object({ url: z.url({ protocol: /^https$/ }), file_size: z.coerce.number().optional() }).parse(await (await ask(`${API}/${id}?phone_number_id=${numberId}`)).json());
    if ((size ?? 0) > most) throw new Error("That file is too big");
    const data = Buffer.from(await (await ask(url)).arrayBuffer());
    if (data.length > most) throw new Error("That file is too big");
    return data;
  }

  function toIncoming({ timestamp, text, audio, image, document }: Message): Incoming {
    const file = image ?? document;
    const name = file && (file.filename ?? nameFor(file.mime_type));
    return {
      text: (text?.body ?? file?.caption ?? "").trim(), sentAt: timestamp * SECOND,
      voice: async () => (audio ? { audio: await load(audio.id, MAX_VOICE_BYTES), type: plainType(audio.mime_type) } : null),
      files: async () => (file && name ? [{ name, data: await load(file.id, MAX_FILE_BYTES) }] : []),
    };
  }

  /** Why a message is left alone, or null if it is one to act on. It never repeats what was written or who wrote it. */
  function whyNot(item: unknown): string | null {
    const { data } = message.safeParse(item);
    if (!data) return `it is written in a way Kitefall can't read (${Object.keys(item ?? {}).join(", ")})`;
    // People with a WhatsApp username can come without their number.
    if (!data.from) return "Meta did not say which number it came from";
    if (`+${data.from.replace(/^\+/, "")}` !== own) return "it is not from the number in KITEFALL_PHONE";
    // Whatever was sent before Kitefall started is old news, and must not start work now.
    if (data.timestamp * SECOND < startedAt) return "it was sent before Kitefall started";
    return null;
  }

  function take(body: Buffer) {
    const values = news.parse(JSON.parse(body.toString("utf8"))).entry.flatMap(({ changes }) => changes.map(({ value }) => value));
    const ours = values.filter(({ metadata }) => metadata?.phone_number_id === numberId);
    for (const item of ours.flatMap((value) => value.statuses ?? [])) {
      const { data } = failure.safeParse(item);
      if (data) console.error(`WhatsApp could not deliver a reply: ${data.errors.map(({ code, title, message: about, error_data: more }) => `${code} ${more?.details ?? about ?? title ?? ""}`.trim()).join("; ") || "Meta gave no reason"}`);
    }
    const messages = ours.flatMap((value) => value.messages ?? []);
    for (const item of messages) {
      const reason = whyNot(item);
      if (reason) { console.warn(`A WhatsApp message was left alone: ${reason}.`); continue; }
      const data = message.parse(item);
      if (seen.includes(data.id)) continue;
      seen = [...seen, data.id].slice(-REMEMBERED);
      inbox = [...inbox, toIncoming(data)];
    }
  }

  const door: Door = {
    path: `/${randomBytes(16).toString("hex")}`,
    async handle(request, response) {
      if (request.method === "GET") {
        const query = new URL(request.url ?? "/", "http://door").searchParams;
        const isMeta = query.get("hub.mode") === "subscribe" && query.get("hub.verify_token") === password;
        response.writeHead(isMeta ? 200 : 403, { "Content-Type": "text/plain" }).end(isMeta ? query.get("hub.challenge") : undefined);
        return;
      }
      const body = request.method === "POST" ? await readBody(request) : null;
      if (!body || !isSigned(body, String(request.headers["x-hub-signature-256"] ?? ""), appSecret)) { response.writeHead(403).end(); return; }
      response.writeHead(200).end();
      take(body);
    },
  };

  const write = (type: "text" | "image" | "audio", content: object) => post(`${numberId}/messages`, { messaging_product: "whatsapp", recipient_type: "individual", to: own, type, [type]: content });
  async function deliver(text: string, link?: string) {
    const isVoice = link?.endsWith(".mp3");
    const isCaption = Boolean(link) && !isVoice && text.length <= MAX_CAPTION;
    if (link) await write(isVoice ? "audio" : "image", { link, ...(isCaption && text ? { caption: text } : {}) });
    if (text && !isCaption) await write("text", { body: text.slice(0, MAX_BODY) });
  }

  const line: LinkLine = {
    async poll() { const messages = [...inbox]; inbox = []; return messages; },
    /** One after the other, so they arrive in the order they were written. */
    send(text, link) {
      const sent = turn.then(() => deliver(text, link));
      turn = sent.catch(() => { /* Whoever sent it hears about it. */ });
      return sent;
    },
  };

  return {
    line, door,
    /** Tells Meta where the door is. The address is new each time, and Meta knocks once before it agrees. */
    async connect(address: string) {
      const where = { object: "whatsapp_business_account", callback_url: address + door.path, verify_token: password, fields: "messages" };
      await pause(waitMs);
      for (let tries = 1; ; tries++) {
        try {
          await post(`${appId}/subscriptions`, where, `${appId}|${appSecret}`);
          await post(`${accountId}/subscribed_apps`, {});
          return;
        } catch (cause) {
          if (tries === CONNECT_TRIES) throw cause;
          await pause(gapMs);
        }
      }
    },
  };
}
