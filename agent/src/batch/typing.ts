import { z } from "zod";
import type { RowPage } from "../handed-tab.ts";
import { type Language, inWords } from "../language.ts";
import type { Reporter, Result } from "../worker.ts";
import { matchChoices } from "./choices.ts";
import { type Ending, endingOf } from "./ending.ts";
import type { List } from "./list.ts";
import { type Pattern, type ShownStep, findPattern } from "./pattern.ts";
import { type PlannedRow, type Review, planRows, reviewOf } from "./plan.ts";
import { type RowState, runRows } from "./run.ts";

const MATCH_MS = 40_000;
const MOST_SPOKEN_LEFT = 3;

/** The rows of a job, as the board shows them. */
export const savedRows = z.object({
  id: z.string(), name: z.string(), site: z.string(), /** How long the user's own row took. 0 if Kitefall typed that one too. */ yoursMs: z.number(),
  rows: z.array(z.object({ label: z.string(), state: z.enum(["todo", "doing", "in", "left", "yours"]), why: z.string() })),
});
export type Rows = z.infer<typeof savedRows>;
/** One row as it was typed, by the user or by the agent, and what the page said to it. */
export type Shown = { steps: ShownStep[]; saw: { text: string; isAfter: boolean }[]; path: string; tookMs: number };
export type Ready = { pattern: Pattern; rows: readonly PlannedRow[]; end: Ending; review: Review; tookMs: number };
export type Save = (path: string, content: string) => Promise<string | null>;

const asCsv = (rows: readonly (readonly string[])[]) => rows.map((row) => row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll("\"", "\"\"")}"` : cell)).join(",")).join("\n");
const seconds = (ms: number) => Math.max(1, Math.round(ms / 1000));
const timeOf = (ms: number) => (seconds(ms) < 100 ? `${seconds(ms)} s` : `${Math.round(ms / 60_000)} min`);

/** Works out from one row how all the others are typed. */
export async function learnRow(list: List, { steps, saw, path, tookMs }: Shown, match = matchChoices): Promise<Ready> {
  const pattern = await match(findPattern(steps, list), list, AbortSignal.timeout(MATCH_MS));
  const rows = planRows(pattern, list);
  return { pattern, rows, end: endingOf(path, saw), review: reviewOf(pattern, list, rows), tookMs };
}

/** What the board shows before the first of the others is typed. */
export const freshRows = ({ rows, pattern }: Ready, shown: "yours" | "in"): Rows["rows"] => rows.map(({ label }, index) => ({ label, state: index === pattern.shown ? shown : "todo", why: "" }));

/** The list with one more column that says what became of every row. */
function saveOutcome(name: string, list: List, rows: Rows["rows"], save: Save): Promise<string | null> {
  const words: Record<RowState, string> = { in: "Typed by Kitefall", yours: "Typed by you", left: "Left", doing: "Left", todo: "Not started" };
  return save(`${name}, what went in.csv`, asCsv([[...list.headers, "Kitefall"], ...list.rows.map((row, index) => [...row, `${words[rows[index].state]}${rows[index].why ? `: ${rows[index].why}` : ""}`])]));
}

type Typing = { list: List; ready: Ready; start: Rows; page: RowPage; language: Language; report: Pick<Reporter, "rows" | "step" | "ask">; signal: AbortSignal; save: Save };
/** Types all the other rows, keeps the board up to date, and says how it went. */
export async function typeRows({ list, ready: { pattern, rows: planned, end }, start, page, language, report, signal, save }: Typing): Promise<Result> {
  const startedAt = Date.now();
  let { rows } = start;
  const mark = (index: number, state: RowState, why = "") => {
    rows = rows.map((row, at) => (at === index ? { ...row, state, why } : row));
    report.rows({ ...start, rows });
    if (state === "doing") report.step("type", `Typing “${rows[index].label}”`);
  };
  let isStuck = false;
  try {
    await runRows({ rows: planned, shown: pattern.shown, start: pattern.start, end, page, signal, told: {
      mark,
      goOn: async (label, why, isFirst) => {
        const answer = await report.ask({ kind: "approve", text: isFirst ? inWords(language, `“${label}” didn’t go in. Go on with the next row`, `“${label}” nahi gaya. Agli row karun`) : inWords(language, "Three rows in a row didn’t go in. Go on", "Lagataar teen rows nahi gayi. Aage badhun"), detail: why });
        return answer === "yes";
      },
    } });
  } catch (cause) {
    if (signal.aborted) throw cause;
    console.error("The list stopped:", cause);
    isStuck = true;
  } finally {
    await page.clear().catch(() => { /* The tab may be closed already. */ });
  }
  const file = await saveOutcome(start.name, list, rows, save);
  return tellRows(rows, { language, tookMs: Date.now() - startedAt, isStuck, files: file ? [file] : [] });
}

type Told = { language: Language; tookMs: number; isStuck: boolean; files: string[] };
/** Says how it went, with only what was counted. */
export function tellRows(rows: Rows["rows"], { language, tookMs, isStuck, files }: Told): Result {
  const count = (state: RowState) => rows.filter((row) => row.state === state).length;
  const [wentIn, left, untouched] = [count("in"), rows.filter(({ state }) => state === "left"), count("todo")];
  const names = left.slice(0, MOST_SPOKEN_LEFT).map(({ label }) => label).join(", ") + (left.length > MOST_SPOKEN_LEFT ? ` and ${left.length - MOST_SPOKEN_LEFT} more` : "");
  const summary = [
    wentIn === 0 ? inWords(language, "No row went in.", "Koi row nahi gayi.") : inWords(language, `${wentIn} ${wentIn === 1 ? "row is" : "rows are"} in. It took ${timeOf(tookMs)}.`, `${wentIn} rows ho gayi, ${timeOf(tookMs)} mein.`),
    left.length > 0 && inWords(language, `Left for you: ${names}.`, `Aapke liye baaki: ${names}.`),
    untouched > 0 && inWords(language, `${untouched} ${untouched === 1 ? "wasn’t" : "weren’t"} started.`, `${untouched} shuru nahi hui.`),
    isStuck && inWords(language, "The tab could no longer be reached.", "Tab tak pahunch nahi paaya."),
  ].filter(Boolean).join(" ");
  const isDone = wentIn > 0 && !isStuck && untouched === 0;
  return {
    isDone, summary, files, details: left.map(({ label, why }) => `- ${label}: ${why}`).join("\n"),
    yourStep: isDone && left.length > 0 ? { text: inWords(language, `Type ${left.length === 1 ? `“${left[0].label}”` : `the ${left.length} rows that are left`} yourself`, `Bachi hui ${left.length} ${left.length === 1 ? "row" : "rows"} khud bhar do`), minutes: Math.min(60, Math.max(1, left.length)), lastDate: null } : null,
  };
}
