import { z } from "zod";

const URL_LISTEN = "https://api.sarvam.ai/speech-to-text";

/** Turns a recording of up to 30 seconds into text, keeping English words in English script. */
export async function listen(audio: Buffer, type: string): Promise<string> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(audio)], { type }), `voice.${type.split("/")[1]}`);
  form.set("model", "saaras:v4");
  form.set("mode", "codemix");
  form.set("language_code", "unknown");
  const response = await fetch(URL_LISTEN, { method: "POST", headers: { "api-subscription-key": key }, body: form, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Sarvam could not transcribe it (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return z.object({ transcript: z.string() }).parse(await response.json()).transcript.trim();
}
