import { PART_SECONDS, transcribe } from "./listen.ts";
import { withParts } from "./parts.ts";
import { inPlainPlaces, writeFile } from "./sandbox.ts";

const MAX_HOURS = 2;
const AT_ONCE = 5;
const MAX_RETURNED = 60_000;
const SPLIT = `ffmpeg -loglevel error -i "$1" -t ${MAX_HOURS * 3600} -vn -ac 1 -ar 16000 -f segment -segment_time ${PART_SECONDS} "$2/%05d.wav"`;

const stamp = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");

type Options = { signal: AbortSignal; onProgress: (done: number, all: number) => void };

/** Listens to every part, a few at a time. */
async function hearAll(names: string[], read: (name: string) => Promise<Buffer>, { signal, onProgress }: Options): Promise<string[]> {
  const said = new Map<number, string>();
  let next = 0;
  async function work() {
    while (next < names.length) {
      signal.throwIfAborted();
      const index = next++;
      const audio = await read(names[index]);
      // A part that fails is marked in the transcript, so the notes can't quietly skip it.
      said.set(index, await transcribe(audio, "audio/wav").catch((cause) => { console.error("A part could not be heard:", cause); return "(this part could not be heard)"; }));
      onProgress(said.size, names.length);
    }
  }
  onProgress(0, names.length);
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return names.map((_, index) => said.get(index) ?? "");
}

/** Writes down what is said in a video or recording from the work folder, with the time next to every part. */
export async function writeTranscript(folder: string, path: string, options: Options): Promise<{ file: string; text: string }> {
  const said = await withParts(folder, SPLIT, path, (names, read) => hearAll(names, read, options), options.signal);
  if (said.length === 0) throw new Error("There is no sound in that file");
  const text = said.map((part, index) => `[${stamp(index * PART_SECONDS)}] ${part}`).join("\n");
  const file = `${inPlainPlaces(folder, path).replace(/^\/work\//, "").replace(/\.[^./]+$/, "")}.transcript.txt`;
  if ((await writeFile(folder, file, text, options.signal)).code !== 0) throw new Error("The transcript could not be saved");
  return { file, text: text.length > MAX_RETURNED ? `${text.slice(0, MAX_RETURNED)}\n(The rest is in ${file}. Read it before you write about the whole thing.)` : text };
}
