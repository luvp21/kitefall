import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { type Incoming, type LinkLine, MAX_VOICE_BYTES, nameFor, plainType, readOwnNumber } from "./line.ts";

const API = "https://api.twilio.com";
const SANDBOX = "+14155238886";
/** The sandbox sends one message every three seconds. */
const SEND_GAP_MS = 3100;
const MAX_BODY = 1500;
/** Twilio lists a message some seconds before its photo or voice note is there. */
const MEDIA_COMES_MS = 45_000;

const message = z.object({
  sid: z.string(), body: z.string().nullable(), from: z.string(), direction: z.string(), num_media: z.string().nullable(),
  date_sent: z.string().nullable(), date_created: z.string(),
});
const mediaList = z.object({ media_list: z.array(z.object({ sid: z.string(), content_type: z.string() })) });

type Account = { sid: string; token: string; own: string; from?: string };

/** The Twilio settings from .env, or null if there are none. */
export function readAccount(env: NodeJS.ProcessEnv): Account | null {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, KITEFALL_PHONE: own, TWILIO_WHATSAPP_FROM: from } = env;
  if (!sid && !token) return null;
  if (!sid || !token || !own) throw new Error("WhatsApp needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and KITEFALL_PHONE in .env");
  return { sid, token, own: readOwnNumber(own), from };
}

const handledFile = z.object({ account: z.string(), handled: z.array(z.string()) });
/** More than one look for messages can bring. */
const MOST_REMEMBERED = 200;
/** Remembers which messages were dealt with. So whatever is sent while the laptop is off waits at Twilio, and nothing is ever done twice. */
export function openHandled(file: string, account: string) {
  return {
    /** Null at the very first start. */
    load: () => readFile(file, "utf8").then((text) => { const kept = handledFile.parse(JSON.parse(text)); return kept.account === account ? kept.handled : null; }, (cause) => { if (cause.code === "ENOENT") return null; throw cause; }),
    save: (handled: readonly string[]) => writeFile(file, JSON.stringify({ account, handled }), { mode: 0o600 }),
  };
}
/** What opens the sandbox. It is meant for Twilio, and is no work. */
const JOINS = /^join [a-z]+-[a-z]+$/i;

/** Talks to one phone number over WhatsApp. This laptop asks Twilio for new messages, so nobody can send it anything directly. */
export function openLine({ sid, token, own, from = SANDBOX }: Account, store?: ReturnType<typeof openHandled>, gapMs = SEND_GAP_MS): LinkLine {
  const base = `${API}/2010-04-01/Accounts/${sid}`;
  const headers = { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` };
  const phone = `whatsapp:${own}`;
  /** Dealt with, in this run or an earlier one. */
  let handled: readonly string[] | null = null;
  /** Brought in this run, so it isn't brought again while it is being dealt with. */
  let given: ReadonlySet<string> = new Set();
  /** When a message whose photo isn't there yet was first seen. */
  let seenAt: ReadonlyMap<string, number> = new Map();
  let turn: Promise<void> = Promise.resolve();
  /** Until the first look of this run is over. */
  let isFirstLook = true;

  async function ask(path: string, options: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${base}${path}`, { ...options, headers, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Twilio returned ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response;
  }

  const mediaOf = async (messageSid: string) => mediaList.parse(await (await ask(`/Messages/${messageSid}/Media.json`)).json()).media_list;
  const load = async (messageSid: string, sid: string) => Buffer.from(await (await ask(`/Messages/${messageSid}/Media/${sid}`)).arrayBuffer());
  type Media = z.infer<typeof mediaList>["media_list"];
  async function voiceOf(messageSid: string, media: Media) {
    const recording = media.find(({ content_type: type }) => type.startsWith("audio/"));
    if (!recording) return null;
    const audio = await load(messageSid, recording.sid);
    if (audio.length > MAX_VOICE_BYTES) throw new Error("That voice note is too long");
    return { audio, type: plainType(recording.content_type) };
  }
  async function filesOf(messageSid: string, media: Media) {
    const known = media.flatMap(({ sid: file, content_type: type }) => { const name = nameFor(type); return name ? [{ file, name }] : []; });
    return Promise.all(known.map(async ({ file, name }) => ({ name, data: await load(messageSid, file) })));
  }

  async function post(text: string, mediaUrl?: string) {
    const body = new URLSearchParams({ To: phone, From: `whatsapp:${from}`, ...(text ? { Body: text.slice(0, MAX_BODY) } : {}), ...(mediaUrl ? { MediaUrl: mediaUrl } : {}) });
    await ask("/Messages.json", { method: "POST", body });
  }

  const isTheirs = (item: z.infer<typeof message>) => item.direction === "inbound" && item.from === phone;
  async function remember(sids: readonly string[]) {
    handled = [...(handled ?? []).filter((item) => !sids.includes(item)), ...sids].slice(-MOST_REMEMBERED);
    await store?.save(handled);
  }
  const timeOf = (item: z.infer<typeof message>) => Date.parse(item.date_sent ?? item.date_created);
  const listed = async (which: Record<string, string>) => z.object({ messages: z.array(message) }).parse(await (await ask(`/Messages.json?${new URLSearchParams({ ...which, PageSize: "50" })}`)).json()).messages;
  /**
   * The laptop and our server share one chat, and never run at the same time. What came in while this one was off, and got an answer
   * then, was dealt with by the other one.
   */
  async function leaveAnswered(fresh: readonly z.infer<typeof message>[]) {
    if (fresh.length === 0) return fresh;
    const lastAnswer = Math.max(0, ...(await listed({ To: phone })).filter(({ direction }) => direction.startsWith("outbound")).map(timeOf));
    const [answered, open] = [fresh.filter((item) => timeOf(item) <= lastAnswer), fresh.filter((item) => timeOf(item) > lastAnswer)];
    if (answered.length > 0) await remember(answered.map((item) => item.sid));
    return open;
  }
  /** Null while its photo or voice note is still on the way. */
  async function bring(item: z.infer<typeof message>): Promise<Incoming | null> {
    const count = Number(item.num_media);
    const media = count > 0 ? await mediaOf(item.sid) : [];
    // At first it can be listed as if it held nothing at all, but nobody can send an empty message.
    const isEmpty = count === 0 && !item.body?.trim();
    if (media.length < count || isEmpty) {
      const since = seenAt.get(item.sid) ?? Date.now();
      seenAt = new Map([...seenAt, [item.sid, since]]);
      if (Date.now() - since < MEDIA_COMES_MS) return null;
    }
    return {
      text: item.body?.trim() ?? "", sentAt: timeOf(item), hasFiles: media.some(({ content_type: type }) => !type.startsWith("audio/")),
      voice: () => voiceOf(item.sid, media), files: () => filesOf(item.sid, media), settled: () => remember([item.sid]),
    };
  }

  return {
    takesDocuments: true,
    async poll() {
      const messages = await listed({ From: phone });
      handled ??= await store?.load() ?? null;
      // Whatever was sent before Kitefall was set up is old news, and must not start work now.
      if (!handled) { await remember(messages.map((item) => item.sid)); isFirstLook = false; return []; }
      const known = handled;
      const unknown = messages.filter((item) => isTheirs(item) && !known.includes(item.sid) && !given.has(item.sid) && !JOINS.test(item.body?.trim() ?? "")).reverse();
      const fresh = isFirstLook ? await leaveAnswered(unknown) : unknown;
      isFirstLook = false;
      const brought = await Promise.all(fresh.map(bring));
      // The words that belong to a photo must not come before it, so everything after it waits too.
      const waiting = brought.indexOf(null);
      const news = brought.slice(0, waiting < 0 ? brought.length : waiting).filter((item) => item !== null);
      given = new Set([...given, ...fresh.slice(0, news.length).map((item) => item.sid)]);
      return news;
    },
    send(text, mediaUrl) {
      const sent = turn.then(() => post(text, mediaUrl));
      turn = sent.catch(() => { /* Whoever sent it hears about it. */ }).then(() => new Promise((done) => setTimeout(done, gapMs)));
      return sent;
    },
  };
}
