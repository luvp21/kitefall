import { PART_SECONDS, transcribe } from "./listen.ts";
import { withParts } from "./parts.ts";
import { inPlainPlaces, writeFile } from "./sandbox.ts";
import { type Chapter, type Line, fetchCaptions, fetchSound, linkTo, longWords, readDetails } from "./youtube.ts";

const MAX_HOURS = 2;
const AT_ONCE = 5;
/** About four hours of talking, which the model can read in one go. */
const MAX_RETURNED = 240_000;
const MAX_NAME = 80;
const SPLIT = `ffmpeg -loglevel error -i "$1" -t ${MAX_HOURS * 3600} -vn -ac 1 -ar 16000 -f segment -segment_time ${PART_SECONDS} "$2/%05d.wav"`;

const stamp = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");

type Options = { signal: AbortSignal; onProgress: (done: number, all: number) => void };
export type Transcript = { file: string; text: string };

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

async function hearFile(folder: string, path: string, options: Options): Promise<Line[]> {
  const said = await withParts(folder, SPLIT, path, (names, read) => hearAll(names, read, options), options.signal);
  if (said.length === 0) throw new Error("There is no sound in that file");
  const lines = said.map((text, index) => ({ at: index * PART_SECONDS, text }));
  const isCut = lines.length * PART_SECONDS >= MAX_HOURS * 3600;
  return isCut ? [...lines, { at: MAX_HOURS * 3600, text: `(Only the first ${MAX_HOURS} hours were listened to. Tell the user.)` }] : lines;
}

/** Lines with their times, under the chapter they belong to. */
export function layOut(lines: readonly Line[], chapters: readonly Chapter[]): string {
  const starts = chapters.map((chapter, index) => ({ ...chapter, before: lines.findIndex(({ at }) => at >= Math.floor(chapter.at)), index }));
  return lines.flatMap(({ at, text }, index) => [
    ...starts.filter(({ before }) => before === index).map(({ title, at: from }) => `\n## ${title} (${stamp(Math.floor(from))})`),
    `[${stamp(at)}] ${text}`,
  ]).join("\n").trim();
}

async function keep(folder: string, name: string, text: string, signal: AbortSignal): Promise<Transcript> {
  const file = `${name}.transcript.txt`;
  if ((await writeFile(folder, file, text, signal)).code !== 0) throw new Error("The transcript could not be saved");
  return { file, text: text.length > MAX_RETURNED ? `${text.slice(0, MAX_RETURNED)}\n(The rest is in ${file}. Read it before you write about the whole thing.)` : text };
}

/** Writes down what is said in a video or recording from the work folder, with the time next to every part. */
export async function writeTranscript(folder: string, path: string, options: Options): Promise<Transcript> {
  const lines = await hearFile(folder, path, options);
  return keep(folder, inPlainPlaces(folder, path).replace(/^\/work\//, "").replace(/\.[^./]+$/, ""), layOut(lines, []), options.signal);
}

const fileName = (title: string) => title.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().slice(0, MAX_NAME).trim() || "Video";

/** What is said in a YouTube video. Captions take seconds, so listening is only for videos without good ones. */
export async function readVideo(folder: string, id: string, options: Options): Promise<Transcript> {
  const video = await readDetails(id, options.signal);
  const captions = await fetchCaptions(video, options.signal).catch((cause) => { options.signal.throwIfAborted(); console.error("The captions could not be read:", cause); return null; });
  const lines = captions ?? await hearFile(folder, await fetchSound(folder, id, options.signal), options);
  const heading = [`# ${video.title}`, `By ${video.channel || "unknown"}, ${video.seconds ? longWords(video.seconds) : "length unknown"}. ${linkTo(id)}${video.chapters.length > 0 ? ` ${video.chapters.length} chapters.` : ""}`, captions ? "From the video's captions, so names and terms may be misheard." : "Listened to by Sarvam."].join("\n");
  return keep(folder, fileName(video.title), `${heading}\n\n${layOut(lines, video.chapters)}`, options.signal);
}
