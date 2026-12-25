import { z } from "zod";

const API = "https://api.twilio.com";
const SANDBOX = "+14155238886";
/** The sandbox sends one message every three seconds. */
const SEND_GAP_MS = 3100;
const MAX_BODY = 1500;
const MAX_VOICE_BYTES = 8_000_000;
/** What can come with a message, and what it is called here, as WhatsApp gives no name. */
const FILE_NAMES: Record<string, string> = { "image/jpeg": "Photo from my phone.jpg", "image/png": "Picture from my phone.png", "image/webp": "Picture from my phone.webp", "application/pdf": "Document from my phone.pdf" };

const message = z.object({
  sid: z.string(), body: z.string().nullable(), from: z.string(), direction: z.string(), num_media: z.string().nullable(),
  date_sent: z.string().nullable(), date_created: z.string(),
});
const mediaList = z.object({ media_list: z.array(z.object({ sid: z.string(), content_type: z.string() })) });

export type Incoming = { text: string; sentAt: number; voice: () => Promise<{ audio: Buffer; type: string } | null>; /** Photos and PDFs that came with it. */ files: () => Promise<{ name: string; data: Buffer }[]> };
export type Line = { poll: () => Promise<Incoming[]>; send: (text: string, mediaUrl?: string) => Promise<void> };
type Account = { sid: string; token: string; own: string; from?: string };

/** The WhatsApp settings from .env, or null if WhatsApp isn't set up. */
export function readAccount(env: NodeJS.ProcessEnv): Account | null {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, KITEFALL_PHONE: own, TWILIO_WHATSAPP_FROM: from } = env;
  if (!sid && !token && !own) return null;
  if (!sid || !token || !own) throw new Error("WhatsApp needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and KITEFALL_PHONE in .env");
  const number = own.replace(/[\s-]/g, "");
  if (!/^\+\d{8,15}$/.test(number)) throw new Error("Write KITEFALL_PHONE with its country code, such as +91…");
  return { sid, token, own: number, from };
}

/** Talks to one phone number over WhatsApp. This laptop asks Twilio for new messages, so nobody can send it anything directly. */
export function openLine({ sid, token, own, from = SANDBOX }: Account): Line {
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
    return { audio, type: recording.content_type.split(";")[0] };
  }

  async function filesOf(messageSid: string) {
    const known = (await mediaOf(messageSid)).flatMap(({ sid: file, content_type: type }) => { const name = FILE_NAMES[type.split(";")[0]]; return name ? [{ file, name }] : []; });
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
