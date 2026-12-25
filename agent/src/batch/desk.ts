import { z } from "zod";
import type { Bridge } from "../handed-tab.ts";
import { type Language, inWords } from "../language.ts";
import type { Task, Tasks } from "../tasks.ts";
import type { Reporter, Result } from "../worker.ts";
import { matchChoices } from "./choices.ts";
import { type Ending, endingOf } from "./ending.ts";
import { type List, readList } from "./list.ts";
import { type Pattern, type ShownStep, findPattern } from "./pattern.ts";
import { type PlannedRow, type Review, planRows, reviewOf } from "./plan.ts";
import { type RowState, runRows } from "./run.ts";

/** Lists that were opened and never started are forgotten, the oldest first. */
const MOST_OPEN = 5;
const READ_MS = 5 * 60_000;
const MATCH_MS = 40_000;
const MOST_SPOKEN_LEFT = 3;

/** The rows of a job, as the board shows them. */
export const savedRows = z.object({
  id: z.string(), name: z.string(), site: z.string(), /** How long the user's own row took. */ yoursMs: z.number(),
  rows: z.array(z.object({ label: z.string(), state: z.enum(["todo", "doing", "in", "left", "yours"]), why: z.string() })),
});
export type Rows = z.infer<typeof savedRows>;
export type Shown = { steps: ShownStep[]; saw: { text: string; isAfter: boolean }[]; path: string; tookMs: number };
export type Opened = { id: string; name: string; headers: readonly string[]; rows: readonly (readonly string[])[]; left: number; sent: number };
type Open = { name: string; file: string; list: List; ready: { pattern: Pattern; rows: readonly PlannedRow[]; end: Ending; review: Review; tookMs: number } | null };
type Options = { folder: string; bridge: Pick<Bridge, "typeInTab">; add: Tasks["add"]; save: (path: string, content: string) => Promise<string | null>; read?: typeof readList; match?: typeof matchChoices };

const nameOf = (file: string) => file.split("/").at(-1)!.replace(/\.[^.]+$/, "");
const asCsv = (rows: readonly (readonly string[])[]) => rows.map((row) => row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll("\"", "\"\"")}"` : cell)).join(",")).join("\n");
const seconds = (ms: number) => Math.max(1, Math.round(ms / 1000));
const timeOf = (ms: number) => (seconds(ms) < 100 ? `${seconds(ms)} s` : `${Math.round(ms / 60_000)} min`);

/** "Show it once": holds a list while the user shows how one row is typed, and then types the others. */
export function createDesk({ folder, bridge, add, save, read = readList, match = matchChoices }: Options) {
  let open: ReadonlyMap<string, Open> = new Map();
  const get = (id: string) => { const item = open.get(id); if (!item) throw new Error("That list isn’t open any more. Add it again."); return item; };

  /** The name is the one the user knows. The file itself may have got a number, if there was one like it. */
  async function openList(file: string, given = ""): Promise<Opened> {
    const name = given || nameOf(file);
    const list = await read(folder, file, { signal: AbortSignal.timeout(READ_MS), onSending: () => { /* The panel says so before it sends the file. */ } });
    const id = crypto.randomUUID();
    open = new Map([...open, [id, { name, file, list, ready: null }] as const].slice(-MOST_OPEN));
    return { id, name, headers: list.headers, rows: list.rows, left: list.left, sent: list.sent };
  }

  /** Works out what the user did. Nothing is typed until they have seen it and said yes. */
  async function learn(id: string, { steps, saw, path, tookMs }: Shown): Promise<Review> {
    const item = get(id);
    const pattern = await match(findPattern(steps, item.list), item.list, AbortSignal.timeout(MATCH_MS));
    const rows = planRows(pattern, item.list);
    const review = reviewOf(pattern, item.list, rows);
    open = new Map([...open, [id, { ...item, ready: { pattern, rows, end: endingOf(path, saw), review, tookMs } }]]);
    return review;
  }

  function start(id: string, tab: NonNullable<Task["tab"]>): number {
    const { ready, name } = get(id);
    if (!ready || ready.review.count === 0) throw new Error("There are no rows to do");
    if (new URL(ready.pattern.start).origin !== tab.site) throw new Error("That was shown on another website");
    const rows = ready.rows.map(({ label }, index) => ({ label, state: index === ready.pattern.shown ? "yours" as const : "todo" as const, why: "" }));
    const said = `Type the other ${ready.review.count} rows of “${name}” the way I showed.`;
    return add([{ title: `Type “${name}” into ${new URL(tab.site).hostname.replace(/^www\./, "")}`, details: said, rows: { id, name, site: tab.site, yoursMs: ready.tookMs, rows } }], { said, tab }).length;
  }

  /** The list with one more column that says what became of every row. */
  async function saveOutcome({ name, list }: Open, rows: Rows["rows"]): Promise<string | null> {
    const words: Record<RowState, string> = { in: "Typed by Kitefall", yours: "Typed by you", left: "Left", doing: "Left", todo: "Not started" };
    return save(`${name}, what went in.csv`, asCsv([[...list.headers, "Kitefall"], ...list.rows.map((row, index) => [...row, `${words[rows[index].state]}${rows[index].why ? `: ${rows[index].why}` : ""}`])]));
  }

  async function run(task: Task, report: Reporter, signal: AbortSignal): Promise<Result> {
    const item = open.get(task.rows!.id);
    if (!item?.ready || !task.tab) throw new Error("The list is gone");
    const { pattern, rows: planned, end } = item.ready;
    const { language } = task.note;
    const page = bridge.typeInTab(task.tab, signal);
    const startedAt = Date.now();
    let { rows } = task.rows!;
    const mark = (index: number, state: RowState, why = "") => {
      rows = rows.map((row, at) => (at === index ? { ...row, state, why } : row));
      report.rows({ ...task.rows!, rows });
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
    const file = await saveOutcome(item, rows);
    return tellRows(rows, { language, tookMs: Date.now() - startedAt, isStuck, files: file ? [file] : [] });
  }

  return { open: openList, learn, start, run };
}
export type Desk = ReturnType<typeof createDesk>;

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
