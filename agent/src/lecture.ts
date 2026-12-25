import { constants } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { PART_SECONDS, transcribe } from "./listen.ts";
import { run, writeFile } from "./sandbox.ts";

const MAX_HOURS = 2;
const AT_ONCE = 5;
const MAX_RETURNED = 60_000;

const stamp = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");

type Options = { signal: AbortSignal; onProgress: (done: number, all: number) => void };

/**
 * Writes down what is said in a video or recording from the work folder, with the time next to every part. The media file is
 * only ever opened inside the sandbox, as it can come from anywhere.
 */
export async function writeTranscript(folder: string, path: string, { signal, onProgress }: Options): Promise<{ file: string; text: string }> {
  const parts = `.kitefall-${crypto.randomUUID()}`;
  try {
    const { code, output } = await run(folder, `mkdir "$2" && ffmpeg -loglevel error -i "$1" -t ${MAX_HOURS * 3600} -vn -ac 1 -ar 16000 -f segment -segment_time ${PART_SECONDS} "$2/%05d.wav"`, { args: [path, parts], signal });
    if (code !== 0) throw new Error(`The sound could not be read: ${output.slice(-200).replace(/\s+/g, " ")}`);
    const names = (await readdir(join(folder, parts))).sort();
    if (names.length === 0) throw new Error("There is no sound in that file");

    let next = 0;
    let finished = 0;
    const said = new Map<number, string>();
    async function work() {
      while (next < names.length) {
        signal.throwIfAborted();
        const index = next++;
        const audio = await readFile(join(folder, parts, names[index]), { flag: constants.O_RDONLY | constants.O_NOFOLLOW });
        // A part that fails is marked in the transcript, so the notes can't quietly skip it.
        said.set(index, await transcribe(audio, "audio/wav").catch((cause) => { console.error("A part could not be heard:", cause); return "(this part could not be heard)"; }));
        finished += 1;
        onProgress(finished, names.length);
      }
    }
    onProgress(0, names.length);
    await Promise.all(Array.from({ length: AT_ONCE }, work));

    const text = names.map((_, index) => `[${stamp(index * PART_SECONDS)}] ${said.get(index) ?? ""}`).join("\n");
    const file = `${path.replace(/^\/work\//, "").replace(/\.[^./]+$/, "")}.transcript.txt`;
    const written = await writeFile(folder, file, text, signal);
    if (written.code !== 0) throw new Error("The transcript could not be saved");
    return { file, text: text.length > MAX_RETURNED ? `${text.slice(0, MAX_RETURNED)}\n(The rest is in ${file}. Read it before you write about the whole thing.)` : text };
  } finally {
    // Removes only the folder made above, by the random name it was given.
    await run(folder, 'rm -rf -- "$1"', { args: [parts] }).catch((cause) => console.error("The sound parts could not be removed:", cause));
  }
}
