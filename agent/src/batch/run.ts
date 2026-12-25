import { setTimeout as wait } from "node:timers/promises";
import type { RowPage } from "../handed-tab.ts";
import { type Ending, type Verdict, isSamePath, judge } from "./ending.ts";
import { isSameChoice, loose } from "./pattern.ts";
import type { Move, PlannedRow } from "./plan.ts";

export type RowState = "todo" | "doing" | "in" | "left" | "yours";
type Told = { mark: (index: number, state: RowState, why?: string) => void; /** Asks whether to go on after trouble. */ goOn: (label: string, why: string, isFirst: boolean) => Promise<boolean> };
type Options = { rows: readonly PlannedRow[]; shown: number; start: string; end: Ending; page: RowPage; signal: AbortSignal; told: Told; pace?: Partial<typeof PACE> };

/** How long to wait for a page, and how often to look. */
const PACE = { lookMs: 120, placeMs: 8000, endMs: 10_000 };
/** The first rows are typed so that the user can follow them. */
const SLOW_ROWS = 2;
const TROUBLE_IN_A_ROW = 3;
const LOOK_FIRST = "Look on the page before you type it again.";

const nameOf = ({ target: { label, name } }: Move) => label || name || "A field";

/** Types a list into a page the way the user showed. A row only counts once the page answers the way it did for the user's own row. */
export async function runRows({ rows, shown, start, end, page, signal, told, pace }: Options): Promise<void> {
  const { lookMs, placeMs, endMs } = { ...PACE, ...pace };
  let wentIn = 0;
  let inTrouble = 0;
  let hasAsked = false;
  let isFresh = !isSamePath(new URL(start).pathname, end.path);

  async function until<T>(limitMs: number, look: () => Promise<T | null>): Promise<T | null> {
    const giveUp = Date.now() + limitMs;
    for (;;) {
      signal.throwIfAborted();
      const seen = await look();
      if (seen !== null || Date.now() >= giveUp) return seen;
      await wait(lookMs, undefined, { signal });
    }
  }

  /** The page's own words for why the next place never came up. */
  async function reasonFor(move: Move): Promise<string> {
    const { invalid } = await page.state();
    const isOption = move.target.role === "option" || move.kind === "pick";
    return invalid || (isOption ? `“${move.value || nameOf(move)}” isn’t one of the choices on the page` : `“${nameOf(move)}” wasn’t on the page`);
  }

  /** Does one thing. Returns what went wrong, or null. */
  async function make(move: Move, isQuick: boolean): Promise<string | null> {
    const found = await until(placeMs, () => page.find(move.target));
    if (!found) return reasonFor(move);
    if (move.kind === "fill") {
      const problem = found.value === move.value ? null : await page.put("fill", move.value, isQuick);
      // Some pages write a phone number or a date their own way as soon as it is typed.
      return problem && loose((await page.find(move.target))?.value ?? "") !== loose(move.value) ? `${nameOf(move)}: ${problem}` : null;
    }
    if (move.kind === "choose") {
      // Lists such as the cities of a state are only there once the state is chosen.
      const option = await until(placeMs / 2, async () => (await page.find(move.target))?.options.find((one) => isSameChoice(one, move.value)) ?? null);
      return option === null ? `“${move.value}” isn’t one of the choices for “${nameOf(move)}”` : page.put("choose", option, isQuick);
    }
    if ((move.kind === "tick" || move.kind === "pick") && found.isTicked === (move.value !== "no")) return null;
    return page.tap(move.kind === "enter" ? "enter" : "click", isQuick);
  }

  async function doRow({ moves, cells }: PlannedRow, isQuick: boolean): Promise<Verdict> {
    if (isFresh) await page.open(start);
    for (const move of moves!.slice(0, -1)) {
      const problem = await make(move, isQuick);
      if (problem) return { isIn: false, why: problem };
    }
    const last = moves!.at(-1)!;
    const found = await until(placeMs, () => page.find(last.target));
    if (!found) return { isIn: false, why: await reasonFor(last) };
    const before = await page.state();
    const problem = await page.tap(last.kind === "enter" ? "enter" : "click", isQuick);
    if (problem) return { isIn: false, why: problem };
    return await until(endMs, async () => judge(before, await page.state(), end, cells, rows[shown].cells)) ?? { isIn: false, why: `The page never said that this went in. ${LOOK_FIRST}` };
  }

  for (const [index, row] of rows.entries()) {
    if (index === shown) continue;
    if (!row.moves) { told.mark(index, "left", row.why); continue; }
    told.mark(index, "doing");
    let verdict: Verdict;
    try {
      verdict = await doRow(row, wentIn >= SLOW_ROWS);
    } catch (cause) {
      told.mark(index, "left", `It stopped in the middle of this one. ${LOOK_FIRST}`);
      throw cause;
    }
    told.mark(index, verdict.isIn ? "in" : "left", verdict.isIn ? "" : verdict.why);
    if (verdict.isIn) {
      wentIn += 1;
      inTrouble = 0;
      isFresh = !isSamePath(new URL(start).pathname, end.path);
      continue;
    }
    // What is left of this row on the page must not end up in the next one.
    isFresh = true;
    inTrouble += 1;
    const isLast = rows.every(({ moves }, at) => at <= index || at === shown || moves === null);
    const isWorrying = (wentIn === 0 && !hasAsked) || inTrouble === TROUBLE_IN_A_ROW;
    if (!isWorrying || isLast) continue;
    if (!await told.goOn(row.label, verdict.why, !hasAsked && inTrouble < TROUBLE_IN_A_ROW)) return;
    hasAsked = true;
    inTrouble = 0;
  }
}
