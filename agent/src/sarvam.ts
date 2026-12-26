import { z } from "zod";
import { type Streamed, gather, readDraft } from "./stream.ts";

const URL_CHAT = "https://api.sarvam.ai/v2/chat/completions";
/** Does the work. Runs on Sarvam's Token Factory. */
export const WORK_MODEL = "deepseekv4.1-flash-1214";
/** Listens and talks. Very quick, but not careful enough for the work itself. */
export const TALK_MODEL = "sarvam-105b-conversations";
const TIMEOUT_MS = 60_000;
/** Long scripts take a while to write, so a reply that is still coming in may go on for longer. */
const LONGEST_MS = 300_000;
const ATTEMPTS = 4;
/** Four jobs at once can go over Sarvam's limit for a minute. That passes, so it is waited out instead of failing a job. */
const ATTEMPTS_OVER_LIMIT = 10;
const LONGEST_PAUSE_MS = 10_000;
const OVER_LIMIT = 429;
const MAX_TOKENS = 24_000;
/** With more thinking, the same script took 31 seconds instead of 8. */
const EFFORT = "low";

export type Tool = { type: "function"; function: { name: string; description: string; parameters: object } };
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const reply = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.string().nullish(),
      tool_calls: z.array(z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })).nullish(),
    }),
  })).min(1),
  usage: z.object({ total_tokens: z.number() }).nullish(),
});

export type Move = { id: string; name: string; args: Record<string, unknown> };
export type Reply = { move: Move | null; text: string; tokens: number };

export const defineTool = (name: string, description: string, properties: Record<string, object>, required = Object.keys(properties)): Tool =>
  ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });

const LEAK = /(?:<\/[^<>\n]{1,40}>\s*)?<｜DSML｜/;
const LEAKED_PART = /<｜DSML｜\s*parameter name="(\w+)"[^>]*>([\s\S]*?)(?=<\/|<｜DSML｜|$)/g;
/** Now and then the model writes its next answer inside the one before, with the marks it uses in between. Each goes back to its own place. */
export function untangle(args: Record<string, unknown>): Record<string, unknown> {
  const parts = Object.values(args).flatMap((value) => (typeof value === "string" ? [...value.matchAll(LEAKED_PART)].map(([, name, text]) => [name, text.trim()] as const) : []));
  const clean = Object.fromEntries(Object.entries(args).map(([name, value]) => [name, typeof value === "string" && LEAK.test(value) ? value.split(LEAK)[0].trimEnd() : value]));
  return { ...Object.fromEntries(parts.filter(([name]) => !clean[name])), ...Object.fromEntries(Object.entries(clean).filter(([name, value]) => value || !parts.some(([part]) => part === name))) };
}

function readMove(call: { id: string; function: { name: string; arguments: string } } | undefined): Move | null {
  if (!call) return null;
  try {
    return { id: call.id, name: call.function.name, args: untangle(z.record(z.string(), z.unknown()).parse(JSON.parse(call.function.arguments || "{}"))) };
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const isTemporary = (status: number) => status === OVER_LIMIT || status >= 500;
/** How long to wait before trying again, or null to give up. Not quite the same for everyone, or all jobs would come back at once. */
export function pauseAfter(failed: number, isOverLimit: boolean, luck = Math.random()): number | null {
  if (failed >= (isOverLimit ? ATTEMPTS_OVER_LIMIT : ATTEMPTS)) return null;
  return Math.min(LONGEST_PAUSE_MS, 1000 * 2 ** failed) * (0.75 + luck / 2);
}

async function readWhole(response: Response): Promise<Streamed> {
  const { choices: [{ message }], usage } = reply.parse(await response.json());
  return { call: message.tool_calls?.[0], text: message.content ?? "", tokens: usage?.total_tokens ?? 0 };
}

/** Asks the model for its next move. Busy servers are retried, other errors are not. */
export async function nextMove(model: string, messages: readonly Message[], tools: readonly Tool[], signal?: AbortSignal, only?: string, onDraft?: (text: string) => void): Promise<Reply> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  let problem = "";
  let isOverLimit = false;
  for (let failed = 0; ; failed += 1) {
    signal?.throwIfAborted();
    const pause = failed > 0 ? pauseAfter(failed, isOverLimit) : 0;
    if (pause === null) break;
    if (pause > 0) await wait(pause);
    const quiet = new AbortController();
    const giveUp = () => quiet.abort(new Error("No answer in time"));
    let timer = setTimeout(giveUp, TIMEOUT_MS);
    const stillAlive = () => { clearTimeout(timer); timer = setTimeout(giveUp, TIMEOUT_MS); };
    try {
      const response = await fetch(URL_CHAT, {
        method: "POST",
        headers: { "api-subscription-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, messages, tools, temperature: 0, max_tokens: MAX_TOKENS,
          ...(onDraft ? { stream: true, stream_options: { include_usage: true }, reasoning_effort: EFFORT } : {}),
          tool_choice: only ? { type: "function", function: { name: only } } : "required",
        }),
        signal: AbortSignal.any([quiet.signal, AbortSignal.timeout(LONGEST_MS), ...(signal ? [signal] : [])]),
      });
      if (response.ok) {
        const { call, text, tokens } = onDraft && response.body ? await gather(response.body, (soFar) => onDraft(readDraft(soFar)), stillAlive) : await readWhole(response);
        return { move: readMove(call), text, tokens };
      }
      isOverLimit = response.status === OVER_LIMIT;
      problem = `Sarvam returned ${response.status}: ${(await response.text()).slice(0, 300)}`;
      if (!isTemporary(response.status)) break;
    } catch (cause) {
      signal?.throwIfAborted();
      isOverLimit = false;
      problem = `Could not reach Sarvam: ${cause instanceof Error ? cause.message : String(cause)}`;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(problem);
}
