import { z } from "zod";

const target = z.object({ tag: z.string().max(20), type: z.string().max(30), role: z.string().max(30), label: z.string().max(200), name: z.string().max(200), nth: z.number().int().min(0).max(500) });
export const shownStep = z.object({
  kind: z.enum(["fill", "choose", "pick", "tick", "press", "enter", "private"]), target, value: z.string().max(2000), options: z.array(z.string().max(200)).max(200), url: z.string().max(2000),
  /** The user left it as it was. */
  isUntouched: z.boolean().default(false),
});
/** One thing the user did on the page while they showed how it goes. */
export type ShownStep = z.infer<typeof shownStep>;
export type Target = z.infer<typeof target>;
export type Table = { headers: readonly string[]; rows: readonly (readonly string[])[] };

/** Where a value comes from: a column of the list, perhaps written another way, or the same thing every time. */
export type Source = { column: number; way: string; /** What the page calls each thing in the list, where the two differ: M is Male. */ map?: Readonly<Record<string, string>> } | { same: string };
export type PatternStep = Pick<ShownStep, "kind" | "target" | "options"> & { source: Source | null };
export type Pattern = { steps: readonly PatternStep[]; /** The row the user did. */ shown: number; start: string };

export const loose = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}@+]+/gu, "");
const pad = (part: number) => String(part).padStart(2, "0");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads a date the way it is written in India: the day comes first. */
export function readDate(text: string): [year: number, month: number, day: number] | null {
  const said = text.trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]00:00.*)?$/.exec(said);
  const usual = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(said);
  const worded = /^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*[-/., ]+(\d{4})$/i.exec(said);
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]].map(Number) : usual ? [usual[3], usual[2], usual[1]].map(Number) : worded ? [Number(worded[3]), MONTHS.indexOf(worded[2].toLowerCase()) + 1, Number(worded[1])] : [0, 0, 0];
  const isReal = month >= 1 && month <= 12 && day >= 1 && new Date(year, month - 1, day).getDate() === day;
  return isReal ? [year, month, day] : null;
}
const asDate = (write: (year: number, month: number, day: number) => string) => (cell: string) => { const date = readDate(cell); return date ? write(...date) : null; };
const wordsOf = (cell: string) => cell.trim().split(/\s+/);

type Way = { name: string; /** Said after the column's name, so the user can see what happens to it. */ words: string; write: (cell: string) => string | null };
/** How people write the same thing differently. The first one that fits is taken, so the plain ones come first. */
const WAYS: readonly Way[] = [
  { name: "as it is", words: "", write: (cell) => cell.trim() },
  { name: "iso date", words: "as a date", write: asDate((year, month, day) => `${year}-${pad(month)}-${pad(day)}`) },
  { name: "slash date", words: "as a date", write: asDate((year, month, day) => `${pad(day)}/${pad(month)}/${year}`) },
  { name: "dash date", words: "as a date", write: asDate((year, month, day) => `${pad(day)}-${pad(month)}-${year}`) },
  { name: "month first", words: "as a date, month first", write: asDate((year, month, day) => `${pad(month)}/${pad(day)}/${year}`) },
  { name: "first word", words: "only the first word", write: (cell) => wordsOf(cell)[0] || null },
  { name: "last word", words: "only the last word", write: (cell) => (wordsOf(cell).length > 1 ? wordsOf(cell).at(-1) ?? null : null) },
  { name: "all but the last word", words: "without the last word", write: (cell) => (wordsOf(cell).length > 1 ? wordsOf(cell).slice(0, -1).join(" ") : null) },
  { name: "last ten digits", words: "only the last 10 digits", write: (cell) => { const digits = cell.replace(/\D/g, ""); return digits.length >= 10 && digits.length <= 13 ? digits.slice(-10) : null; } },
  { name: "digits", words: "only the digits", write: (cell) => { const digits = cell.replace(/\D/g, ""); return digits.length >= 3 ? digits : null; } },
  { name: "whole number", words: "without decimals", write: (cell) => (/^\d+(\.0+)?$/.test(cell.trim()) ? cell.trim().split(".")[0] : null) },
];
export const wayWords = (name: string) => WAYS.find((way) => way.name === name)?.words ?? "";

const YES = /^(yes|y|true|1|haan|✓|✔|x)$/i;
const NO = /^(no|n|false|0|nahi|)$/i;
export const isYes = (cell: string): boolean | null => (YES.test(cell.trim()) ? true : NO.test(cell.trim()) ? false : null);

const isLike = (header: string, label: string) => {
  const [a, b] = [loose(header), loose(label)];
  return a !== "" && b !== "" && (a === b ? 2 : a.includes(b) || b.includes(a) ? 1 : 0);
};
/** Whether an option on the page and a cell in the list are the same answer. */
export const isSameChoice = (cell: string, option: string) => loose(cell) !== "" && loose(cell) === loose(option);

/** Every place in this row that could have given the value, the best one first. */
function sourcesIn(row: readonly string[], headers: readonly string[], { kind, value, target: { label } }: ShownStep): Source[] {
  if (kind === "tick") return row.flatMap((cell, column) => (isLike(headers[column], label) && isYes(cell) === (value === "yes") ? [{ column, way: "as it is" }] : []));
  if (loose(value) === "") return [];
  const isChoice = kind !== "fill";
  return row.flatMap((cell, column) => {
    const isAlike = isSameChoice(cell, value);
    const exact = isChoice ? -1 : WAYS.findIndex(({ write }) => write(cell) === value.trim());
    // Typed a little differently, such as in small letters, still counts, but only if nothing fits exactly.
    const at = exact >= 0 ? exact : isAlike ? 0 : -1;
    return at < 0 ? [] : [{ column, way: WAYS[at].name, rank: at * 3 - Number(isLike(headers[column], label)) * 4 }];
  }).toSorted((a, b) => a.rank - b.rank).map(({ column, way }) => ({ column, way }));
}

/**
 * A field the user left alone in their row, because the list says "No" or nothing there. It follows the column that has its name.
 * Without such a column it is none of our business.
 */
function sourceLeftAlone(row: readonly string[], headers: readonly string[], used: ReadonlySet<number>, { kind, value, target: { label } }: ShownStep): Source | null {
  const fits = (cell: string) => (kind === "tick" ? isYes(cell) === (value === "yes") : value === "" && cell.trim() === "");
  const column = headers.map((header, index) => ({ index, rank: used.has(index) || !fits(row[index] ?? "") ? 0 : Number(isLike(header, label)) })).toSorted((a, b) => b.rank - a.rank)[0];
  return column && column.rank > 0 ? { column: column.index, way: "as it is" } : null;
}

/** A press only depends on the list if it was a choice, such as an entry in a menu. */
const canVary = ({ kind, target: { role } }: ShownStep) => ["fill", "choose", "pick", "tick"].includes(kind) || (kind === "press" && ["option", "radio", "menuitem"].includes(role));
const isSamePlace = (a: ShownStep, b: ShownStep) => a.kind === b.kind && a.target.label === b.target.label && a.target.name === b.target.name && a.target.nth === b.target.nth && (a.kind !== "tick" || a.target.type === b.target.type);

/** Someone who corrects a typing mistake only means the last thing they typed. */
export const tidySteps = (steps: readonly ShownStep[]) => steps.filter((step, index) => {
  if (!["fill", "choose", "pick", "tick"].includes(step.kind)) return true;
  const nextPress = steps.findIndex((other, at) => at > index && (other.kind === "press" || other.kind === "enter"));
  return !steps.slice(index + 1, nextPress < 0 ? undefined : nextPress).some((other) => isSamePlace(step, other));
});

const MONEY = /\b(pay|buy|purchase|order now|place (your )?order|transfer|withdraw|donate|checkout|check out)\b|भुगतान|खरीदें/i;
export class CannotRepeat extends Error {}

/** Finds the row the user did, and where each thing they entered came from. Nothing is guessed: what isn't in the list is the same every time, and the user is told so. */
export function findPattern(everything: readonly ShownStep[], { headers, rows }: Table): Pattern {
  const all = tidySteps(everything);
  const steps = all.filter(({ isUntouched }) => !isUntouched);
  const secret = steps.find(({ kind }) => kind === "private");
  if (secret) throw new CannotRepeat(`“${secret.target.label || "One field"}” is private, and Kitefall never types that. It can't repeat this page.`);
  const payment = steps.find(({ kind, target: { label } }) => kind === "press" && MONEY.test(label));
  if (payment) throw new CannotRepeat(`“${payment.target.label}” looks like a payment, and Kitefall never repeats those.`);
  const named = (list: readonly ShownStep[]) => list.map((step) => (step.kind === "press" ? { ...step, value: step.target.label } : step));
  const entered = named(steps);
  const day = steps.find(({ kind, target: { label } }) => kind === "press" && /^\d{1,2}$/.test(label));
  if (day) throw new CannotRepeat("A day picked in a calendar can’t be repeated for other dates. Show it once more, and type the date.");
  const typed = entered.filter(({ kind, value }) => kind === "fill" && value.trim());
  if (typed.length === 0) throw new CannotRepeat("Nothing was typed yet. Do one row from your list, from start to finish.");
  if (!["press", "enter"].includes(steps.at(-1)?.kind ?? "")) throw new CannotRepeat("The row isn’t saved yet. Press the button that sends it, and then say it’s done.");
  const scores = rows.map((row) => entered.filter((step) => canVary(step) && step.kind !== "tick" && sourcesIn(row, headers, step).length > 0).length);
  const shown = scores.indexOf(Math.max(...scores));
  const isFound = shown >= 0 && typed.filter((step) => sourcesIn(rows[shown], headers, step).length > 0).length * 2 >= typed.length;
  if (!isFound) throw new CannotRepeat("None of the rows in the list has what you typed. Type one row the way it is in the list.");
  const sourceOf = (step: ShownStep | undefined) => (step && canVary(step) ? sourcesIn(rows[shown], headers, step)[0] : undefined);
  const used = new Set(entered.flatMap((step) => { const source = sourceOf(step); return source && "column" in source ? [source.column] : []; }));
  return {
    shown, start: steps[0].url,
    steps: named(all).flatMap((step, index, list): PatternStep[] => {
      const { kind, target, options, value, isUntouched } = step;
      if (isUntouched) {
        const source = sourceLeftAlone(rows[shown], headers, used, step);
        return source ? [{ kind, target, options, source }] : [];
      }
      const next = list[index + 1];
      // A few letters typed to find an entry stand for the whole entry.
      const isSearching = kind === "fill" && next?.target.role === "option" && loose(next.value).includes(loose(value));
      const source = sourceOf(step) ?? (isSearching ? sourceOf(next) : undefined);
      // A menu entry that isn't in the list is just another button.
      return [{ kind, target, options, source: source ?? (kind === "press" || kind === "enter" ? null : { same: value }) }];
    }),
  };
}

/** What goes into a place for this row. Null if the cell can't be written that way, such as a date that is no date. */
export function valueFor(source: Source, row: readonly string[]): string | null {
  if ("same" in source) return source.same;
  const cell = (row[source.column] ?? "").trim();
  if (cell === "") return "";
  return source.map?.[cell] ?? WAYS.find(({ name }) => name === source.way)?.write(cell) ?? null;
}
