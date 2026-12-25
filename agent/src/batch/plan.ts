import { type Pattern, type PatternStep, type Source, type Table, type Target, isSameChoice, isYes, valueFor, wayWords } from "./pattern.ts";

export type Move = { kind: PatternStep["kind"]; target: Target; value: string };
/** One row, ready to be typed. Without moves it is left to the user, and `why` says so. */
export type PlannedRow = { label: string; cells: readonly string[]; moves: readonly Move[] | null; why: string };
/** What the user sees before they say yes. */
export type Review = {
  pairs: { place: string; column: string; how: string; example: string }[]; same: { place: string; value: string }[]; presses: string[]; unused: string[];
  shown: string; left: { label: string; why: string }[]; count: number;
};

const nameOf = ({ label, name }: Target) => label || name || "A field";
const isColumn = (source: Source | null): source is Extract<Source, { column: number }> => source !== null && "column" in source;

/** The column that says who or what a row is about: the first one that was typed and has letters in it. */
const nameColumn = ({ steps }: Pattern, { rows }: Table) => {
  const typed = steps.flatMap(({ kind, source }) => (kind === "fill" && isColumn(source) ? [source.column] : []));
  return typed.find((column) => rows.filter((row) => /\p{L}{2}/u.test(row[column] ?? "")).length * 2 > rows.length) ?? typed[0] ?? 0;
};

class NotPossible extends Error {}
function moveFor({ kind, target, options, source }: PatternStep, row: readonly string[], headers: readonly string[]): Move {
  if (!source) return { kind, target, value: "" };
  const value = valueFor(source, row);
  const cell = isColumn(source) ? (row[source.column] ?? "").trim() : "";
  const column = isColumn(source) ? headers[source.column] : "";
  if (value === null) throw new NotPossible(`“${cell}” in ${column} doesn’t fit the way you showed${isColumn(source) && wayWords(source.way) ? `, ${wayWords(source.way)}` : ""}`);
  if (kind === "fill") return { kind, target, value };
  if (kind === "tick") {
    const isOn = isYes(value);
    if (isOn === null) throw new NotPossible(`“${cell}” in ${column} is neither yes nor no`);
    return { kind, target, value: isOn ? "yes" : "no" };
  }
  if (value === "") throw new NotPossible(`${column} is empty`);
  const option = options.find((one) => isSameChoice(value, one)) ?? value;
  // A choice is found on the page by its own name.
  return kind === "choose" ? { kind, target, value: option } : { kind, target: { ...target, label: option, nth: 0 }, value: option };
}

export function planRows(pattern: Pattern, table: Table): PlannedRow[] {
  const name = nameColumn(pattern, table);
  return table.rows.map((cells, index) => {
    const label = cells[name] || `Row ${index + 1}`;
    try {
      return { label, cells, moves: pattern.steps.map((step) => moveFor(step, cells, table.headers)), why: "" };
    } catch (cause) {
      if (cause instanceof NotPossible) return { label, cells, moves: null, why: cause.message };
      throw cause;
    }
  });
}

const MOST_NAMED = 4;
const ENTRY = "The entry you pick";
const howOf = (source: Extract<Source, { column: number }>) => {
  const renamed = Object.entries(source.map ?? {}).filter(([entry, option]) => !isSameChoice(entry, option));
  if (renamed.length === 0) return wayWords(source.way);
  return renamed.slice(0, MOST_NAMED).map(([entry, option]) => `${entry} is ${option}`).join(", ") + (renamed.length > MOST_NAMED ? ` and ${renamed.length - MOST_NAMED} more` : "");
};

const exampleOf = (kind: Move["kind"], value: string) => (kind === "tick" ? (value === "yes" ? "Ticked" : "Not ticked") : value);

type Pair = Review["pairs"][number];
/** Finding an entry by typing takes two steps on the page, and is one thing to the user. */
const once = (pairs: readonly Pair[]) => pairs.filter(({ place, column }, index) => pairs.findIndex((other) => other.column === column && (other.place === place || place === ENTRY)) === index);

export function reviewOf(pattern: Pattern, table: Table, rows: readonly PlannedRow[]): Review {
  const next = rows.findIndex(({ moves }, index) => index !== pattern.shown && moves !== null);
  const used = new Set(pattern.steps.flatMap(({ source }) => (isColumn(source) ? [source.column] : [])));
  return {
    pairs: once(pattern.steps.flatMap(({ kind, target, source }, index) => (isColumn(source) ? [{ place: target.role === "option" ? ENTRY : nameOf(target), column: table.headers[source.column], how: howOf(source), example: exampleOf(kind, rows[next]?.moves?.[index].value ?? "") }] : []))),
    same: pattern.steps.flatMap(({ kind, target, source }) => (source && !isColumn(source) ? [{ place: nameOf(target), value: exampleOf(kind, source.same) }] : [])),
    presses: pattern.steps.flatMap(({ kind, target }) => (kind === "press" && target.role !== "option" ? [nameOf(target)] : kind === "enter" ? ["Enter"] : [])),
    unused: table.headers.filter((_, index) => !used.has(index)),
    shown: rows[pattern.shown].label,
    left: rows.flatMap(({ label, moves, why }, index) => (moves === null && index !== pattern.shown ? [{ label, why }] : [])),
    count: rows.filter(({ moves }, index) => moves !== null && index !== pattern.shown).length,
  };
}
