import { structuredPatch } from "diff";

const MAX_LINES = 60;
const MAX_LINE = 200;
const MAX_NAMES = 24;
const OUTPUT_LINES = 14;

export const lineMarks = ["same", "added", "removed", "gap"] as const;
export type Line = { mark: (typeof lineMarks)[number]; number: number | null; text: string };
/** One edit to one file, short enough to show on the board. */
export type Change = { path: string; isNew: boolean; added: number; removed: number; lines: Line[] };
/** What the last test run printed. Names are only there when the test tool prints them. */
export type Checks = { passed: number; failed: number; tests: { name: string; isPassed: boolean }[] };
/** What the agent is working on in the folder. `draft` is what it is writing right now, and empty while it thinks. The rest is kept so it can still be seen once the task is over. */
export type Bench = { change: Change | null; checks: Checks | null; output: string; pages: { count: number; at: number } | null; draft: string | null };

const cut = (text: string) => (text.length > MAX_LINE ? `${text.slice(0, MAX_LINE - 1)}…` : text);

/** Compares a file before and after an edit. Null if nothing changed. */
export function describeChange(path: string, before: string | null, after: string): Change | null {
  if (before === after) return null;
  const { hunks } = structuredPatch(path, path, before ?? "", after, "", "", { context: 2 });
  const lines = hunks.flatMap((hunk, index): Line[] => {
    let old = hunk.oldStart;
    let now = hunk.newStart;
    const shown = hunk.lines.filter((line) => !line.startsWith("\\")).map((line): Line => {
      const text = cut(line.slice(1));
      if (line.startsWith("+")) return { mark: "added", number: now++, text };
      if (line.startsWith("-")) return { mark: "removed", number: old++, text };
      old += 1;
      return { mark: "same", number: now++, text };
    });
    return index === 0 ? shown : [{ mark: "gap", number: null, text: "" }, ...shown];
  });
  const count = (mark: Line["mark"]) => lines.filter((line) => line.mark === mark).length;
  return { path, isNew: before === null, added: count("added"), removed: count("removed"), lines: lines.slice(0, MAX_LINES) };
}

const total = (output: string, pattern: RegExp) => {
  const found = [...output.matchAll(pattern)].at(-1)?.[1];
  return found === undefined ? null : Number(found);
};

/** Test names as Node's own runner and `pytest -v` print them. A failing test is printed twice, so the last word wins. */
function readNames(output: string): Checks["tests"] {
  const node = [...output.matchAll(/^\s*([✔✖]) (.+?) \([\d.]+m?s\)/gmu)].map(([, sign, name]) => [name, sign === "✔"] as const);
  const python = [...output.matchAll(/^\S+::(\S+) (PASSED|FAILED|ERROR)/gm)].map(([, name, word]) => [name, word === "PASSED"] as const);
  return [...new Map([...node, ...python])].map(([name, isPassed]) => ({ name: cut(name), isPassed }));
}

/** Reads the result of a test run out of what it printed. Null if this wasn't one. */
export function readChecks(output: string): Checks | null {
  const tests = readNames(output);
  const make = (passed: number, failed: number): Checks => ({ passed, failed, tests: tests.length === passed + failed && tests.length <= MAX_NAMES ? tests : [] });

  const nodePassed = total(output, /^(?:ℹ|#) pass (\d+)$/gm);
  if (nodePassed !== null) return make(nodePassed, total(output, /^(?:ℹ|#) fail (\d+)$/gm) ?? 0);

  const jest = [...output.matchAll(/^\s*Tests:?\s+(.*\b(?:passed|failed)\b.*)$/gm)].at(-1)?.[1];
  const pytest = [...output.matchAll(/^=* ?(.*\b\d+ (?:passed|failed|errors?)\b.* in [\d.]+s.*)$/gm)].at(-1)?.[1];
  const line = jest ?? pytest;
  if (line) return make(total(line, /(\d+) passed/g) ?? 0, (total(line, /(\d+) failed/g) ?? 0) + (total(line, /(\d+) errors?/g) ?? 0));

  const ran = total(output, /^Ran (\d+) tests? in /gm);
  if (ran === null) return null;
  const failed = (total(output, /^FAILED \(.*?failures=(\d+)/gm) ?? 0) + (total(output, /^FAILED \(.*?errors=(\d+)/gm) ?? 0);
  return make(Math.max(0, ran - failed), failed);
}

/** The end of what a command printed, without colour codes. */
export const lastLines = (output: string) =>
  output.replace(/\u001b\[[\d;]*[A-Za-z]/g, "").replace(/[^\n]*\r(?!\n)/g, "").trimEnd().split("\n").slice(-OUTPUT_LINES).map(cut).join("\n");
