import "server-only";
import { z } from "zod";
import { KEYTERMS } from "./keyterms";

const BASE_URL = "https://api.sarvam.ai";
const CHAT_MODEL = "sarvam-105b-conversations";
const VISION_MODEL = "gemma4";
const DECISION_MODEL = "sarvam-prism";
const SPEECH_MODEL = "saaras:v4";
const VOICE_MODEL = "bulbul:v4-flash";
const VOICE = "shubh_enhi_companion";
const TIMEOUT_MS = 15_000;
const MAX_TOKENS = 400;
const MAX_TOOL_TOKENS = 3000;

export type ChatMessage = { role: "user" | "assistant"; content: string };

const chatResponse = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.string().nullish(),
      tool_calls: z.array(z.object({ function: z.object({ arguments: z.string() }) })).nullish(),
    }),
  })).min(1),
});
const choiceResponse = z.object({
  answers: z.object({
    answer: z.object({ choice: z.string(), probabilities: z.record(z.string(), z.number()) }),
  }),
});

async function post(path: string, body: object | FormData): Promise<unknown> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const response = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "api-subscription-key": key, ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }) },
    body: body instanceof FormData ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Sarvam ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  return response.json();
}

/** Writes a short reply in Bada Bhai's voice. */
export async function chat(system: string, messages: ChatMessage[]): Promise<string> {
  const data = chatResponse.parse(await post("/v2/chat/completions", {
    model: CHAT_MODEL,
    max_tokens: MAX_TOKENS,
    temperature: 0.4,
    messages: [{ role: "system", content: system }, ...messages],
  }));
  const text = data.choices[0].message.content?.trim();
  if (!text) throw new Error("Sarvam returned an empty reply");
  return text;
}

type Tool = { name: string; description: string; parameters: object };

/** Forces one tool call and returns its arguments. Steadier on Sarvam 105B than JSON schema mode. */
async function forceTool(model: string, system: string, messages: object[], tool: Tool): Promise<Record<string, unknown>> {
  const data = chatResponse.parse(await post("/v2/chat/completions", {
    model,
    max_tokens: MAX_TOOL_TOKENS,
    temperature: 0,
    messages: [{ role: "system", content: system }, ...messages],
    tools: [{ type: "function", function: tool }],
    tool_choice: { type: "function", function: { name: tool.name } },
  }));
  const args = data.choices[0].message.tool_calls?.[0]?.function.arguments;
  if (!args) throw new Error("Sarvam did not call the tool");
  return z.record(z.string(), z.unknown()).parse(JSON.parse(args));
}

export const callTool = (system: string, messages: ChatMessage[], tool: Tool) =>
  forceTool(CHAT_MODEL, system, messages, tool);

/** Reads a picture with a Token Factory model, because Sarvam 105B only takes text. */
export const readImage = (system: string, image: string, tool: Tool) =>
  forceTool(VISION_MODEL, system, [{
    role: "user",
    content: [{ type: "image_url", image_url: { url: image } }, { type: "text", text: "Read this screen." }],
  }], tool);

/** Asks Prism to pick one option and returns its probability. */
export async function decide(state: string, instructions: string, criteria: Record<string, string>) {
  const data = choiceResponse.parse(await post("/v2/systemone", {
    model: DECISION_MODEL,
    state,
    questions: { answer: { type: "choice", instructions, criteria } },
  }));
  const { choice, probabilities } = data.answers.answer;
  return { choice, confidence: probabilities[choice] ?? 0 };
}

/** Turns a short recording into text, keeping English words in English script. */
export async function listen(recording: Blob): Promise<string> {
  const form = new FormData();
  form.set("file", recording, `voice.${recording.type.split("/")[1]}`);
  form.set("model", SPEECH_MODEL);
  form.set("mode", "codemix");
  form.set("language_code", "unknown");
  form.set("keyterms", JSON.stringify(KEYTERMS));
  return z.object({ transcript: z.string() }).parse(await post("/speech-to-text", form)).transcript;
}

/** Speaks text and returns base64 MP3. Hindi words should already be in Devanagari. */
export async function synthesize(text: string, language: "hi-IN" | "en-IN"): Promise<string> {
  const data = await post("/text-to-speech", {
    text, language_code: language, model: VOICE_MODEL, speaker: VOICE, output_audio_codec: "mp3",
  });
  return z.object({ audios: z.array(z.string()).min(1) }).parse(data).audios[0];
}
