import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { refusal } from "./key.ts";

const URL_LISTEN = "https://api.sarvam.ai/speech-to-text";
/** Sarvam takes up to 30 seconds in one go. */
export const PART_SECONDS = 28;
const MAX_PARTS = 12;

/** Reads one recording of up to 30 seconds. */
export async function transcribe(audio: Buffer, type: string): Promise<string> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(audio)], { type }), `voice.${type.split("/")[1]}`);
  form.set("model", "saaras:v4");
  form.set("mode", "codemix");
  form.set("language_code", "unknown");
  const response = await fetch(URL_LISTEN, { method: "POST", headers: { "api-subscription-key": key }, body: form, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw refusal(response.status, `Sarvam could not transcribe it (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return z.object({ transcript: z.string() }).parse(await response.json()).transcript.trim();
}

const splitWithFfmpeg = (audio: Buffer, folder: string) => new Promise<void>((done, fail) => {
  const child = spawn("ffmpeg", ["-loglevel", "error", "-i", "pipe:0", "-t", String(PART_SECONDS * MAX_PARTS), "-ac", "1", "-ar", "16000", "-f", "segment", "-segment_time", String(PART_SECONDS), join(folder, "%03d.wav")], { stdio: ["pipe", "ignore", "pipe"] });
  let problem = "";
  child.stderr.on("data", (chunk) => { problem += chunk; });
  child.stdin.on("error", () => { /* It read as much as it needed. */ });
  child.on("error", fail);
  child.on("close", (code) => (code === 0 ? done() : fail(new Error(`ffmpeg could not read the recording: ${problem.slice(0, 200)}`))));
  child.stdin.end(audio);
});

/** Turns a recording into text, keeping English words in English script. Long ones are cut into parts that are read side by side. */
export async function listen(audio: Buffer, type: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-voice-"));
  try {
    const isSplit = await splitWithFfmpeg(audio, folder).then(() => true, (cause) => { console.warn("Reading the recording in one piece:", cause.message); return false; });
    const parts = isSplit ? await Promise.all((await readdir(folder)).sort().map((name) => readFile(join(folder, name)))) : [];
    if (parts.length < 2) return await transcribe(audio, type);
    return (await Promise.all(parts.map((part) => transcribe(part, "audio/wav")))).filter(Boolean).join(" ");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
