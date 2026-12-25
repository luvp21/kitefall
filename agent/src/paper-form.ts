import { readFile } from "node:fs/promises";
import { z } from "zod";
import { type Scan, UNREAD, readScan } from "./document-ai.ts";
import { isPrivateField, isPromise } from "./gate.ts";
import { withParts } from "./parts.ts";
import { inPlainPlaces, insideWork, run, writeFile } from "./sandbox.ts";

const place = z.object({
  n: z.number(), page: z.number(), kind: z.enum(["line", "cell", "letters", "tick", "field"]), box: z.array(z.number()).length(4), cells: z.array(z.array(z.number()).length(2)).optional(),
  field: z.string().optional(), state: z.string().optional(), hint: z.string().optional(), options: z.array(z.string()).optional(),
});
/** An empty place on a form. Its number stands in the form's text, where the answer belongs. */
export type Place = z.infer<typeof place>;
const looked = z.object({ all: z.number(), pages: z.array(z.object({ text: z.string().nullable() })), places: z.array(place) });
const answerList = z.array(z.object({ place: z.coerce.number().int(), question: z.string().catch(""), answer: z.union([z.string(), z.number(), z.boolean()]).transform((said) => (said === true ? "yes" : said === false ? "" : String(said))) })).min(1);
const filled = z.object({ file: z.string(), problems: z.array(z.object({ n: z.number(), why: z.string() })) });

export type Answer = { n: number; question: string; text: string };
export type PaperForm = { path: string; base: Buffer; text: string; places: readonly Place[]; sent: number; left: number; /** Where the filled form is, once there is one. */ file: string | null; answers: readonly Answer[] };
/** The answers as the agent gave them, or null if they make no sense. */
export function readAnswers(value: unknown): Answer[] | null {
  const parsed = answerList.safeParse(value);
  return parsed.success ? parsed.data.map(({ place: n, question, answer }) => ({ n, question, text: answer })) : null;
}
type Options = { signal: AbortSignal; script: string; /** Quarter turns to the right, for a photo that came out sideways. */ turn: number; onSending: (pages: number) => void; read?: (scan: Scan, signal: AbortSignal) => Promise<string[]> };

const FORM_TYPES = /\.(pdf|jpe?g|png|webp|bmp)$/i;
const SIGNATURE = /signature|\bsign\b|thumb|हस्ताक्षर|अंगूठा|સહી|கையொப்பம்|సంతకం|ಸಹಿ|ഒപ്പ്|স্বাক্ষর|ਦਸਤਖ/i;
const MARK = /\[(\d+)\]/g;
const script = await readFile(new URL("../sandbox/form.py", import.meta.url), "utf8");
const FORM = `python3 -c '${script.replaceAll("'", "'\\''")}'`;

/** Finds every empty place on a form, and what is asked there. Pages that are pictures are read by Sarvam, with a number in each empty place. */
export async function openForm(folder: string, path: string, { signal, script: language, turn, onSending, read = readScan }: Options): Promise<PaperForm> {
  if (!FORM_TYPES.test(path)) throw new Error("Only a PDF or a photo of a form can be filled in this way");
  return withParts(folder, `${FORM} look "$1" "$2" ${[0, 90, 180, 270].includes(turn) ? turn : 0}`, path, async (_, open) => {
    const { all, pages, places } = looked.parse(JSON.parse((await open("form.json")).toString("utf8")));
    const sent = pages.filter(({ text }) => text === null).length;
    if (sent > 0) onSending(sent);
    const seen = sent > 0 ? await read({ data: await open("marked.pdf"), type: "application/pdf", script: language, writing: "printed" }, signal) : [];
    const said = pages.map(({ text }, index) => text ?? seen[pages.slice(0, index).filter((page) => page.text === null).length] ?? UNREAD);
    return { path, base: await open("base.pdf"), text: said.length === 1 ? said[0] : said.map((text, index) => `## Page ${index + 1}\n${text}`).join("\n\n"), places, sent, left: all - pages.length, file: null, answers: [] };
  }, signal);
}

/** The words next to an empty place: before it, or else after it on the same line. */
export function wordsAt(text: string, n: number): string {
  const line = text.split("\n").find((one) => one.includes(`[${n}]`)) ?? "";
  const [before, after = ""] = line.split(`[${n}]`);
  const clean = (part: string) => part.replace(/[|:.…_\s]+/g, " ").trim();
  return clean(before.split("]").at(-1) ?? "") || clean(after.split("[")[0]);
}

/** Why the user has to write this themselves, or null. Kept in code, like the same rule for websites. */
export function leftToUser({ kind }: Pick<Place, "kind">, question: string, near: string): string | null {
  const isAbout = (test: (words: string) => boolean) => test(question) || test(near);
  if (isAbout((label) => isPrivateField({ type: "text", label }))) return "ID, card and account numbers are written by the user";
  if (isAbout((words) => SIGNATURE.test(words))) return "only the user can sign";
  return kind === "tick" && isAbout(isPromise) ? "only the user can make that promise" : null;
}

const KINDS: Record<Place["kind"], string> = { line: "a line", cell: "a box", letters: "a row of letter boxes", tick: "a tick box", field: "a field" };
const isOnLine = (one: Place, other: Place) => one.page === other.page && Math.min(one.box[3], other.box[3]) - Math.max(one.box[1], other.box[1]) > 0.5 * Math.min(one.box[3] - one.box[1], other.box[3] - other.box[1]);
/** Where a place is, for a number that got lost when the page was read. */
function whereIs(form: PaperForm, one: Place): string {
  const line = form.places.filter((other) => other.n !== one.n && isOnLine(one, other)).sort((a, b) => a.box[0] - b.box[0]);
  const [left, right] = [line.findLast(({ box }) => box[0] < one.box[0]), line.find(({ box }) => box[0] > one.box[0])];
  const [above, below] = [form.places.find(({ n }) => n === one.n - 1), form.places.find(({ n }) => n === one.n + 1)];
  const spot = left || right ? `on one line with ${[left && `[${left.n}] left of it`, right && `[${right.n}] right of it`].filter(Boolean).join(" and ")}` : [above && `below [${above.n}]`, below && `above [${below.n}]`].filter(Boolean).join(" and ");
  return `[${one.n}] is ${KINDS[one.kind]}, ${spot}`;
}

const listOf = (form: PaperForm, kind: Place["kind"], say: (one: Place) => string) => form.places.filter((one) => one.kind === kind).map(say).join(", ");
/** What the agent reads about the form. */
export function tellForm(form: PaperForm): string {
  const choices = form.places.filter(({ options }) => options?.length).map(({ n, options }) => `[${n}] ${options?.join(" / ")}`).join("; ");
  const notes = [
    ["Tick boxes", listOf(form, "tick", ({ n }) => `[${n}]`)], ["Rows of boxes for one letter each", listOf(form, "letters", ({ n, cells }) => `[${n}] has ${cells?.length ?? 0}`)], ["Choose one of these", choices],
    ["Only the user writes these by hand, so leave them empty and never ask for what goes there", form.places.filter((one) => leftToUser(one, "", wordsAt(form.text, one.n))).map(({ n }) => `[${n}] ${wordsAt(form.text, n).slice(0, 40)}`).join(", ")],
    ["These numbers got lost in the text but the places are there, so match them by where they are", form.places.filter(({ n }) => !form.text.includes(`[${n}]`)).map((one) => whereIs(form, one)).join("; ")],
    ["Pages that were left out, tell the user", form.left > 0 ? String(form.left) : ""],
  ].filter(([, what]) => what).map(([title, what]) => `${title}: ${what}`);
  return `This is the whole form, so don't read it again, and never cut up or enlarge the photo. ${form.places.length} empty places. Each number stands where the answer goes, next to or right above its question. Some are only decoration, such as a line under a title.\n${notes.join("\n")}\n\n${form.text}\n\nWhere every number sits on the page is measured already, so there is nothing to look up in the picture. Your next call is fill_form with all answers, or ask_user if something is missing.`;
}

const isTick = (form: PaperForm, n: number) => form.places.find((one) => one.n === n)?.kind === "tick";
/** The form's text with the answers in it, for whoever checks the work and can't see pictures. */
const asText = (form: PaperForm, answers: readonly Answer[]) => form.text.replace(MARK, (_, number: string) => {
  const answer = answers.find(({ n }) => n === Number(number));
  if (isTick(form, Number(number))) return answer ? "[ticked]" : "[not ticked]";
  return answer ? answer.text : "(empty)";
});

export type Filled = { form: PaperForm; refused: { n: number; question: string; why: string }[]; problems: { n: number; why: string }[] };
/** Writes the answers on the form and saves it as a new file. The original is never changed. New answers are added to the ones from before, and an empty one takes an answer away. */
export async function fillForm(folder: string, form: PaperForm, given: readonly Answer[], signal: AbortSignal): Promise<Filled> {
  const checked = given.map((answer) => {
    const at = form.places.find(({ n }) => n === answer.n);
    return { ...answer, text: answer.text.replace(/\s+/g, " ").trim(), at, why: at ? leftToUser(at, answer.question, wordsAt(form.text, answer.n)) : "there is no such place" };
  });
  const isNew = (n: number) => !checked.some((answer) => answer.n === n);
  const wanted = [...form.answers.filter(({ n }) => isNew(n)), ...checked.filter(({ text, why }) => text && !why).map(({ n, question, text }) => ({ n, question, text }))];
  const refused = checked.flatMap(({ n, question, why }) => (why ? [{ n, question, why }] : []));
  if (wanted.length === 0 && !form.file) return { form, refused, problems: [] };
  const job = wanted.map(({ n, text }) => ({ place: form.places.find((one) => one.n === n), text }));
  const target = form.file ?? `${inPlainPlaces(folder, form.path).replace(/^\/work\//, "").replace(/^Attached\//, "").replace(/\.[^./]+$/, "")}, filled in.pdf`;
  const { code, output } = await run(folder, `${FORM} fill "$1" "$2" "$3"`, { input: form.base, args: [JSON.stringify(job), insideWork(folder, target), form.file ? "again" : "new"], signal });
  if (code !== 0) throw new Error(`The form could not be filled in: ${output.slice(-200).replace(/\s+/g, " ")}`);
  const { file: name, problems } = filled.parse(JSON.parse(output.trim().split("\n").at(-1) ?? ""));
  const file = target.replace(/[^/]*$/, name);
  const answers = wanted.filter(({ n }) => !problems.some((problem) => problem.n === n));
  if ((await writeFile(folder, `${file.replace(/\.pdf$/, "")}.text.txt`, asText(form, answers), signal)).code !== 0) throw new Error("The form's text could not be saved");
  return { form: { ...form, file, answers }, refused, problems };
}

/** What the agent is told after filling in. */
export function tellFilled({ form, refused, problems }: Filled): string {
  const empty = form.places.filter(({ n }) => !form.answers.some((answer) => answer.n === n)).map(({ n }) => `[${n}]${wordsAt(form.text, n) ? ` ${wordsAt(form.text, n).slice(0, 40)}` : ""}`);
  const list = (title: string, lines: readonly string[]) => (lines.length > 0 ? `\n${title}:\n${lines.map((line) => `- ${line}`).join("\n")}` : "");
  return [
    form.file ? `Saved as ${form.file}. The user sees it on the board already. What is written is listed here, so don't open, read or show the file again. Never change the file with a command, only with fill_form. If nothing here has to be put right, call finish now.` : "Nothing was written, so there is no file yet.", list("Written", form.answers.map(({ n, question, text }) => `[${n}] ${question}: ${isTick(form, n) ? "ticked" : text}`)),
    list("Did not fit, so it was not written. Make it shorter and call fill_form again with only these", problems.map(({ n, why }) => `[${n}] ${why}`)),
    list("Left empty for the user. Name these in your_step", refused.map(({ n, question, why }) => `[${n}] ${question}: ${why}`)), empty.length > 0 ? `\nStill empty: ${empty.join(", ")}` : "",
  ].filter(Boolean).join("");
}
