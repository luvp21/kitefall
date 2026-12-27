import { run } from "./sandbox.ts";

const FOLDER = "Attached";
export const MAX_FILE = 25_000_000;
export const MAX_FILES = 5;
const MAX_NAME = 80;
const MAX_COPIES = 99;
const TAKEN = 17;
const SAME = 18;
/** Pictures, documents and tables. Nothing that could be run. */
const KINDS = ["jpg", "jpeg", "png", "webp", "tif", "tiff", "bmp", "gif", "pdf", "docx", "xlsx", "pptx", "odt", "ods", "odp", "csv", "txt", "md"];
/** Exactly what `keepAttached` gives back, so nobody can point a job at another place. */
export const attachedPath = /^Attached\/[^/\0\r\n]{1,120}$/;

/** A plain name with a kind that is allowed, or null. */
export function readName(name: string): { stem: string; kind: string } | null {
  const last = name.normalize("NFKC").split(/[\\/]/).at(-1) ?? "";
  const kind = /\.([a-z]+)$/i.exec(last)?.[1].toLowerCase() ?? "";
  if (!KINDS.includes(kind)) return null;
  const stem = last.slice(0, -kind.length - 1).replace(/[^\p{L}\p{M}\p{N} _()-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim();
  return { stem: stem || "File", kind };
}

/** Puts a file in the work folder, without ever replacing another one. The same file sent again stays where it is. Returns where it is. `place` is always one of our own names. */
export async function keepAttached(folder: string, name: string, data: Buffer, place = FOLDER): Promise<string> {
  const known = readName(name);
  if (!known) throw new Error("Kitefall can take photos, PDFs, Office files and text");
  if (data.length === 0) throw new Error("That file is empty");
  for (let copy = 1; copy <= MAX_COPIES; copy++) {
    const path = `${place}/${known.stem}${copy > 1 ? ` ${copy}` : ""}.${known.kind}`;
    // Written from inside the sandbox, so a link planted in the folder can't lead outside it.
    const { code } = await run(folder, `mkdir -p ${place} && { if [ -e "$1" ]; then cmp -s - "$1" && exit ${SAME}; exit ${TAKEN}; fi; set -C; cat > "$1"; }`, { input: data, args: [path] });
    if (code === 0 || code === SAME) return path;
    if (code !== TAKEN) throw new Error("The file could not be saved. Files need the sandbox, see the README");
  }
  throw new Error("There are too many files with that name already");
}

const WHERE = "Attached, in the work folder:";
const NOTHING_SAID = "Read this, tell me what it says and do what it needs.";
/** The user's message together with what they attached to it. */
export const withFiles = (text: string, files: readonly string[]) => (files.length === 0 ? text : `${text || NOTHING_SAID}\n${WHERE} ${files.join(", ")}`);
/** Whether a job came from files without a word. */
export const isWordless = (said: string) => said.startsWith(`${NOTHING_SAID}\n${WHERE}`);
/** Files without a word are one job, so there is nothing to split. Null if the user did say something. */
export function onlyFiles(text: string, files: readonly string[]): { title: string; details: string } | null {
  if (files.length === 0 || text !== withFiles("", files)) return null;
  const [name] = files.map((file) => file.slice(FOLDER.length + 1).replace(/\.[^.]+$/, ""));
  return { title: `See what “${name}” needs`, details: text };
}
/** Files without a word, as the answer to a job that asked for them. */
export const asAnswer = (files: readonly string[]) => `Here it is.\n${WHERE} ${files.join(", ")}`;
export const isOnlyAnswer = (answer: string) => answer.startsWith(asAnswer([]).trimEnd());
/** Tells a job about files it doesn't name yet. */
export const carryFiles = (details: string, files: readonly string[]) => {
  const missing = files.filter((file) => !details.includes(file));
  return missing.length === 0 ? details : `${details}\n${WHERE} ${missing.join(", ")}`;
};
/** A file goes to the jobs that name it. If none does, every job hears about it, so it is never lost. */
export function shareFiles<T extends { details: string }>(jobs: readonly T[], files: readonly string[]): T[] {
  const unclaimed = files.filter((file) => !jobs.some(({ details }) => details.includes(file)));
  return jobs.map((job) => ({ ...job, details: carryFiles(job.details, unclaimed) }));
}
