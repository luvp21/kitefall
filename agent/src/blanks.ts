import { insideWork, run } from "./sandbox.ts";

/** "[Your Name]", "<your roll number>" or "{{date}}": a place somebody was meant to fill in. Links, ticks and footnotes also have brackets. */
const BRACKETS = /\[(?=[^\]\n]*\p{L})[^[\]\n]{2,60}\](?!\()/gu;
const OTHERS = /<\s*(?:your|insert|enter|add|name|date)\b[^<>\n]{0,40}>|\{\{[^{}\n]{2,40}\}\}/gi;
const NO_BLANK = /^\[(?:sic|pdf|video|image|music|applause|laughter|inaudible|edited?|link|source|todo|done|\W*x?\W*)\]$/i;
const MOST = 6;

export const findBlanks = (text: string): string[] =>
  [...new Set([...text.matchAll(BRACKETS), ...text.matchAll(OTHERS)].map(([blank]) => blank.replace(/\s+/g, " ")).filter((blank) => !NO_BLANK.test(blank)))].slice(0, MOST);

/** Something somebody will read or send as it is. */
const isLetter = (path: string) => /\.(docx|pdf|txt|md)$/i.test(path);
const READ = 'case "$1" in *.[dD][oO][cC][xX]) unzip -p "$1" word/document.xml | sed -e "s/<\\/w:p>/\\n/g" -e "s/<[^>]*>//g" -e "s/&lt;/</g" -e "s/&gt;/>/g" ;; *.[pP][dD][fF]) pdftotext -layout "$1" - ;; *) cat -- "$1" ;; esac';

/** Blanks that are still in the files a job hands over. A file that can't be read has none we know of. */
export async function blanksIn(folder: string, files: readonly string[], signal?: AbortSignal): Promise<string[]> {
  const texts = await Promise.all(files.filter(isLetter).slice(0, 4).map(async (path) => run(folder, READ, { args: [insideWork(folder, path)], signal }).then(({ output }) => output, () => "")));
  return findBlanks(texts.join("\n"));
}

export const tellBlanks = (blanks: readonly string[], known: readonly string[]) => `Not finished yet. This is still open in what you wrote: ${blanks.join(", ")}. The user should never have to fill in your blanks.
${known.length > 0 ? `You know this about them:\n${known.join("\n")}\n` : ""}Put in what you know. If the text works without the rest, take it out. Ask for what it really needs with ask_user, everything in one question. Then finish again. If the brackets are meant to be there, just finish again.`;
