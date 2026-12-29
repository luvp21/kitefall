import { constants, chmod, copyFile, lstat, readFile, realpath } from "node:fs/promises";
import { basename, extname, join, sep } from "node:path";
import { PLACE_NAMES, isNamedIn } from "./tidy.ts";
import type { Reporter } from "./worker.ts";

/** Things to read, look at or listen to. A script or a program that an agent wrote never lands where a double click would start it. */
const CAN_LEAVE = new Set([
  "pdf", "docx", "doc", "odt", "rtf", "txt", "md", "pptx", "ppt", "odp", "xlsx", "xls", "ods", "csv", "tsv", "json", "srt", "vtt", "ics",
  "png", "jpg", "jpeg", "webp", "gif", "mp3", "wav", "m4a", "ogg", "mp4", "webm", "mov", "zip",
]);
const MOST_COPIES = 50;
const FOR_EVERYONE_TO_READ = 0o644;

type Options = { home: string; folder: string; /** The user's own words. */ said: string; /** Set if they wrote from their phone. Every finished file is sent there anyway. */ isFromPhone?: boolean; report: Pick<Reporter, "step" | "ask"> };
const isCode = (cause: unknown, code: string) => (cause as NodeJS.ErrnoException).code === code;

/** A finished file as it really is on the disk, or null for anything that isn't a plain file of the work folder. */
export async function findFinished(folder: string, name: string): Promise<string | null> {
  const [root, path] = [await realpath(folder), await realpath(join(folder, name)).catch(() => null)];
  if (!path?.startsWith(root + sep) || path.slice(root.length).split(sep).some((part) => part.startsWith("."))) return null;
  return (await lstat(path)).isFile() ? path : null;
}

/** The name it has there, and whether it had to be copied. Another file is never replaced. */
async function putNextTo(from: string, target: string): Promise<{ name: string; isNew: boolean }> {
  const [ending, { size }] = [extname(from), await lstat(from)];
  const isSame = async (path: string) => { const there = await lstat(path); return there.isFile() && there.size === size && (await readFile(path)).equals(await readFile(from)); };
  for (let number = 1; number <= MOST_COPIES; number += 1) {
    const name = number === 1 ? basename(from) : `${basename(from, ending)} (${number})${ending}`;
    const path = join(target, name);
    try {
      await copyFile(from, path, constants.COPYFILE_EXCL);
      await chmod(path, FOR_EVERYONE_TO_READ);
      return { name, isNew: true };
    } catch (cause) {
      if (!isCode(cause, "EEXIST")) throw cause;
      if (await isSame(path).catch(() => false)) return { name, isNew: false };
    }
  }
  throw new Error("There are too many files with that name already");
}

/** Puts a copy of a finished file where the user looks for it, such as on their Desktop. */
export const createSaveCopy = ({ home, folder, said, isFromPhone = false, report }: Options) => async (file: string, wanted: unknown): Promise<string> => {
  const place = PLACE_NAMES.find((name) => name === wanted);
  if (!place) return `A copy can only go to one of these: ${PLACE_NAMES.join(", ")}.`;
  const from = await findFinished(folder, file);
  if (!from) return `There is no finished file called ${file} in the work folder. Look there for its exact name.`;
  if (!CAN_LEAVE.has(extname(from).slice(1).toLowerCase())) return "Only documents, pictures, sound, videos and zip files can be put there. The user can open the folder with this file from the board.";
  const isTheirIdea = isNamedIn(said, place);
  if (!isTheirIdea && isFromPhone) return `No copy is needed. The user wrote from their phone, and the app sends them ${file} there as soon as you finish with it in files. Don't ask them about a folder.`;
  // Their own words are the yes. If the idea came from anywhere else, they are asked.
  if (!isTheirIdea && (await report.ask({ kind: "approve", text: `Put a copy of ${basename(from)} in ${place}` })) !== "yes") return "The user said NO. Nothing was copied.";
  const target = join(home, place);
  if (!await lstat(await realpath(target).catch(() => target)).then((about) => about.isDirectory(), () => false)) return `This laptop has no ${place} folder. Try another one.`;
  report.step("file", `Saving a copy to ${place}`);
  const { name, isNew } = await putNextTo(from, target);
  return isNew ? `Done. It is in the user's ${place} folder as ${name}. The app put it there, so don't look for it again. Tell them the folder and the name.` : `${name} is in the user's ${place} folder already, exactly the same. Tell them the folder and the name.`;
};
