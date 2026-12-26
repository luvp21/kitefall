import { z } from "zod";
import { type Incoming, type LinkLine, MAX_VOICE_BYTES, nameFor, plainType, readOwnNumber } from "./line.ts";

const API = "https://api.twilio.com";
const SANDBOX = "+14155238886";
/** The sandbox sends one message every three seconds. */
const SEND_GAP_MS = 3100;
const MAX_BODY = 1500;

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

/** Talks to one phone number over WhatsApp. This laptop asks Twilio for new messages, so nobody can send it anything directly. */
export function openLine({ sid, token, own, from = SANDBOX }: Account): LinkLine {
  const base = `${API}/2010-04-01/Accounts/${sid}`;
  const headers = { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` };
  const phone = `whatsapp:${own}`;
  let seen: ReadonlySet<string> | null = null;
  let turn: Promise<void> = Promise.resolve();

  async function ask(path: string, options: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${base}${path}`, { ...options, headers, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Twilio returned ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response;
  }

  const mediaOf = async (messageSid: string) => mediaList.parse(await (await ask(`/Messages/${messageSid}/Media.json`)).json()).media_list;
  const load = async (messageSid: string, sid: string) => Buffer.from(await (await ask(`/Messages/${messageSid}/Media/${sid}`)).arrayBuffer());
  async function voiceOf(messageSid: string) {
    const media = await mediaOf(messageSid);
    const recording = media.find(({ content_type: type }) => type.startsWith("audio/"));
    if (!recording) return null;
    const audio = await load(messageSid, recording.sid);
    if (audio.length > MAX_VOICE_BYTES) throw new Error("That voice note is too long");
    return { audio, type: plainType(recording.content_type) };
  }

  async function filesOf(messageSid: string) {
    const known = (await mediaOf(messageSid)).flatMap(({ sid: file, content_type: type }) => { const name = nameFor(type); return name ? [{ file, name }] : []; });
    return Promise.all(known.map(async ({ file, name }) => ({ name, data: await load(messageSid, file) })));
  }

  async function post(text: string, mediaUrl?: string) {
    const body = new URLSearchParams({ To: phone, From: `whatsapp:${from}`, ...(text ? { Body: text.slice(0, MAX_BODY) } : {}), ...(mediaUrl ? { MediaUrl: mediaUrl } : {}) });
    await ask("/Messages.json", { method: "POST", body });
  }

  return {
    async poll() {
      const query = new URLSearchParams({ From: phone, PageSize: "20" });
      const { messages } = z.object({ messages: z.array(message) }).parse(await (await ask(`/Messages.json?${query}`)).json());
      const old = seen;
      seen = new Set([...(old ?? []), ...messages.map((item) => item.sid)]);
      // Whatever was sent before Kitefall started is old news, and must not start work now.
      if (!old) return [];
      return messages.filter((item) => !old.has(item.sid) && item.direction === "inbound" && item.from === phone).reverse().map((item) => ({
        text: item.body?.trim() ?? "", sentAt: Date.parse(item.date_sent ?? item.date_created),
        voice: async () => (Number(item.num_media) > 0 ? voiceOf(item.sid) : null), files: async () => (Number(item.num_media) > 0 ? filesOf(item.sid) : []),
      }));
    },
    send(text, mediaUrl) {
      const sent = turn.then(() => post(text, mediaUrl));
      turn = sent.catch(() => { /* Whoever sent it hears about it. */ }).then(() => new Promise((done) => setTimeout(done, SEND_GAP_MS)));
      return sent;
    },
  };
}
