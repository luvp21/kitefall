import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { transcribe } from "./listen.ts";

const RATE = 16_000;
const BYTES = 2;
const BLOCK_MS = 100;
const BLOCK = (RATE * BYTES * BLOCK_MS) / 1000;
/** Loudness of a block, from 0 to 1. A quiet room is around 0.002, speech near the laptop is well above 0.015. */
const SPEECH = 0.015;
const WAIT_MS = 6000;
const PAUSE_MS = 1300;
const LONGEST_MS = 15_000;
const run = promisify(execFile);
const IDLE = ["call", "--session", "--dest", "org.gnome.Mutter.IdleMonitor", "--object-path", "/org/gnome/Mutter/IdleMonitor/Core", "--method", "org.gnome.Mutter.IdleMonitor.GetIdletime"];

let hasWarned = false;
/** How long nobody touched the keyboard or mouse. Only GNOME is asked, which is what Ubuntu uses. */
export async function idleMs(): Promise<number> {
  try {
    const { stdout } = await run("gdbus", IDLE, { timeout: 2000 });
    return Number(/uint64 (\d+)/.exec(stdout)?.[1] ?? 0);
  } catch (cause) {
    if (!hasWarned) console.warn("Ubuntu didn't say how long the laptop was idle:", (cause as Error).message);
    hasWarned = true;
    return 0;
  }
}

export function loudness(block: Buffer): number {
  const count = Math.floor(block.length / BYTES);
  let sum = 0;
  for (let index = 0; index < count; index += 1) sum += (block.readInt16LE(index * BYTES) / 32768) ** 2;
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/** Stops when nobody speaks, when they have finished, or when it has gone on too long. */
export function isAnswerOver(levels: readonly number[]): boolean {
  const last = levels.findLastIndex((level) => level > SPEECH);
  if (last < 0) return levels.length * BLOCK_MS >= WAIT_MS;
  return (levels.length - 1 - last) * BLOCK_MS >= PAUSE_MS || levels.length * BLOCK_MS >= LONGEST_MS;
}

export function toWav(sound: Buffer): Buffer {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + sound.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * BYTES, 28); head.writeUInt16LE(BYTES, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36); head.writeUInt32LE(sound.length, 40);
  return Buffer.concat([head, sound]);
}

/** Records one answer from the laptop's microphone. Empty if nobody spoke. */
const record = (signal: AbortSignal) => new Promise<Buffer>((done, fail) => {
  const child = spawn("arecord", ["-q", "-t", "raw", "-f", "S16_LE", "-r", String(RATE), "-c", "1"], { stdio: ["ignore", "pipe", "inherit"] });
  signal.addEventListener("abort", () => child.kill(), { once: true });
  let sound = Buffer.alloc(0);
  const levels: number[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    sound = Buffer.concat([sound, chunk]);
    while ((levels.length + 1) * BLOCK <= sound.length && !isAnswerOver(levels)) levels.push(loudness(sound.subarray(levels.length * BLOCK, (levels.length + 1) * BLOCK)));
    if (isAnswerOver(levels)) child.kill();
  });
  child.on("error", fail);
  child.on("close", () => done(levels.some((level) => level > SPEECH) ? sound.subarray(0, levels.length * BLOCK) : Buffer.alloc(0)));
});

/** One spoken answer as text. A silent room is never sent anywhere. */
export async function hearAnswer(signal: AbortSignal): Promise<string> {
  if (signal.aborted) return "";
  const sound = await record(signal);
  return sound.length > 0 && !signal.aborted ? transcribe(toWav(sound), "audio/wav") : "";
}

/** Turns a wav down, so that she can start softly and get louder. */
export function atVolume(wav: Buffer, volume: number): Buffer {
  const start = wav.indexOf("data") + 8;
  const out = Buffer.from(wav);
  for (let at = start; at + 1 < out.length; at += BYTES) out.writeInt16LE(Math.round(out.readInt16LE(at) * volume), at);
  return out;
}
