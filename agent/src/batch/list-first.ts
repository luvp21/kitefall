/** A file name with one of these ends, without its folder. */
const NAMES = /[^\s"“”/\\][^"“”/\\\n,]*\.(csv|tsv|xlsx?|ods|jpe?g|png|webp|heic|pdf|docx)\b/gi;
const LIST_FILE = /[^\s"“”]\.(csv|tsv|xlsx?|ods)\b/i;
/** A photo may show anything, so there the words have to say it is a list. */
const PICTURE = /[^\s"“”]\.(jpe?g|png|webp|heic|pdf|docx)\b/i;
const LIST_WORDS = /\b(list|register|rows|marks|entries|table|all (the |these |those )?\p{L}+s)\b/iu;
const GOES_IN = /\b(enter|type|fill|put|submit|site|website|portal|form|daal\p{L}*|bhar\p{L}*)\b/iu;
/** After that it may have a reason nobody thought of. */
const MOST_REFUSALS = 4;

/** Part of the job from the start. */
const HINT = "\n\nIf each row of the user's list has to go into a form on a website: open the page with the empty form first, then call open_list with their file as it is. It reads sheets and photos for you, so don't read, crop or rewrite the file yourself.";
/** Told once, before the first field of a form is filled. Rows typed before the list is open teach nothing. */
const LIST_FIRST = "Not typed yet. The user gave you a list. If its rows each have to go into this form, call open_list first, and then type the first row: the rest is typed for you. If this form is about something else, type it again.";
const NOT_READ = "Not done, because you don't need to read their list yourself. Open the page with the empty form for one new entry, then call open_list with the file: it is read for you, and you get the first row.";
const READ_ALREADY = "Not done. The list is read already, and reading it again gives the same. If a value looks odd, go on anyway: the user sees all rows before they go in, and the website refuses what it can't take. Type the first row now, then call type_the_rest.";

export const mentionsList = (words: string) => LIST_FILE.test(words) || (PICTURE.test(words) && LIST_WORDS.test(words));
/** The names of the files in the job, without the kind, as what was read from them is saved under the same name. */
const stemsIn = (words: string) => [...words.matchAll(NAMES)].map(([name]) => name.replace(/\.[^.]+$/, "")).filter((stem) => stem.length > 2);

type Options = { /** Whether this job can type a list at all. */ isAble: boolean; isOpen: () => boolean; isTyped: () => boolean };

/** Keeps a job with a list on the short way: open_list reads it once, and the rest is typed at once. */
export function createListFirst(task: string, { isAble, isOpen, isTyped }: Options) {
  const hasList = isAble && mentionsList(task);
  const stems = hasList && GOES_IN.test(task) ? stemsIn(task) : [];
  let isTold = false;
  let refusals = 0;
  return {
    hint: hasList ? HINT : "",
    /** What to answer instead of filling in a field, or null to go on. */
    beforeTyping(): string | null {
      if (!hasList || isTold || isOpen()) return null;
      isTold = true;
      return LIST_FIRST;
    },
    /** What to answer instead of reading a file or running a command on it, or null to go on. */
    beforeReading(what: string): string | null {
      if (isTyped() || refusals >= MOST_REFUSALS || !stems.some((stem) => what.includes(`${stem}.`))) return null;
      refusals += 1;
      return isOpen() ? READ_ALREADY : NOT_READ;
    },
  };
}
