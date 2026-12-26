import { z } from "zod";

const API = "https://api.telegram.org";
const ASK_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;
export const HOLD_S = 50;

const answered = z.looseObject({ ok: z.boolean(), result: z.unknown().optional(), description: z.string().optional(), parameters: z.object({ retry_after: z.number().optional() }).optional() });
export type Answer = z.infer<typeof answered>;
export type Telegram = {
  /** What Telegram says, also when it is a no. */
  ask: (method: string, body?: object, signal?: AbortSignal) => Promise<{ status: number; answer: Answer }>;
  /** The result, or an error. */
  call: (method: string, body?: object, signal?: AbortSignal) => Promise<unknown>;
  file: (path: string) => Promise<Response>;
};

/** The bot that everyone writes to. The token is in every address, so no error may carry one. */
export function createTelegram(token: string, api = API): Telegram {
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Error("TELEGRAM_BOT_TOKEN is not a bot token");
  async function reach(path: string, options: RequestInit): Promise<Response> {
    try { return await fetch(api + path, options); }
    catch (cause) { throw new Error(cause instanceof Error && /Timeout|Abort/.test(cause.name) ? "Telegram took too long to answer" : "There is no connection to Telegram"); }
  }
  async function ask(method: string, body: object = {}, signal?: AbortSignal) {
    const isUpload = body instanceof FormData;
    const limit = AbortSignal.timeout(isUpload ? UPLOAD_TIMEOUT_MS : method === "getUpdates" ? (HOLD_S + 15) * 1000 : ASK_TIMEOUT_MS);
    const response = await reach(`/bot${token}/${method}`, {
      method: "POST", ...(isUpload ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), signal: signal ? AbortSignal.any([limit, signal]) : limit,
    });
    const { data } = answered.safeParse(await response.json().catch(() => null));
    return { status: response.status, answer: data ?? { ok: false, description: "Telegram's answer could not be read" } };
  }
  return {
    ask,
    async call(method, body, signal) {
      const { status, answer } = await ask(method, body, signal);
      if (!answer.ok) throw new Error(`Telegram returned ${status} for ${method}: ${answer.description ?? "no reason"}`);
      return answer.result;
    },
    file: (path) => reach(`/file/bot${token}/${path}`, { signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) }),
  };
}
