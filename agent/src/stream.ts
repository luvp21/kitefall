import { z } from "zod";

const chunk = z.object({
  choices: z.array(z.object({ delta: z.object({
    content: z.string().nullish(),
    reasoning_content: z.string().nullish(),
    tool_calls: z.array(z.object({ index: z.number().default(0), id: z.string().nullish(), function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).nullish() })).nullish(),
  }).nullish() })).default([]),
  usage: z.object({ total_tokens: z.number() }).nullish(),
});
type Call = { id: string; function: { name: string; arguments: string } };
export type Streamed = { call: Call | undefined; text: string; tokens: number };

/**
 * Now and then the model thinks in circles and never decides, which looks alive for minutes. The longest useful thinking
 * we saw was about 10,000 letters, so twice that is a circle, and somebody else is asked.
 */
export const MOST_THINKING = 20_000;

/** Gathers a reply that arrives in pieces. Only the first tool call counts, as the agent makes one move at a time. */
export async function gather(body: ReadableStream<Uint8Array>, onArguments: (soFar: string) => void, onAlive: () => void): Promise<Streamed> {
  const decoder = new TextDecoder();
  let rest = "";
  let result: Streamed = { call: undefined, text: "", tokens: 0 };
  let isFinished = false;
  let thought = 0;

  function take(line: string) {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (data === "[DONE]") { isFinished = true; return; }
    const { choices, usage } = chunk.parse(JSON.parse(data));
    const delta = choices[0]?.delta;
    // Some models put two pieces of one call in the same packet.
    const pieces = (delta?.tool_calls ?? []).filter(({ index }) => index === 0);
    const call = pieces.reduce<Call | undefined>((old, { id, function: part }) => ({
      id: old?.id || (id ?? ""), function: { name: old?.function.name || (part?.name ?? ""), arguments: (old?.function.arguments ?? "") + (part?.arguments ?? "") },
    }), result.call);
    result = { call, text: result.text + (delta?.content ?? ""), tokens: usage?.total_tokens ?? result.tokens };
    if (pieces.length > 0 && call) onArguments(call.function.arguments);
    thought += (delta?.reasoning_content ?? "").length + (delta?.content ?? "").length;
    if (!call && thought > MOST_THINKING) throw new Error("It kept thinking without an answer");
  }

  for await (const bytes of body) {
    onAlive();
    const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    lines.forEach(take);
  }
  if (!isFinished) throw new Error("The reply stopped halfway");
  return result;
}

const LONG_FIELDS = /"(?:command|content|replace)"\s*:\s*"((?:[^"\\]|\\.)*)/s;
/** The code or text being written, read out of arguments that aren't complete yet. */
export function readDraft(soFar: string): string {
  const raw = LONG_FIELDS.exec(soFar)?.[1] ?? "";
  try {
    // A half-finished escape such as \\u09 at the end is left for the next piece.
    return JSON.parse(`"${raw.replace(/\\u[\da-fA-F]{0,3}$/, "")}"`);
  } catch {
    return "";
  }
}
