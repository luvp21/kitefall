import { loose } from "./pattern.ts";

/** What a page says about itself, to tell whether a row really went in. */
export type PageState = { path: string; /** Changes whenever the page loads again. */ page: number; /** How many text fields have something in them. */ typed: number; notices: string[]; invalid: string };
/** How the user's own row ended. */
export type Ending = { path: string; /** What the page said then, or nothing. */ notice: string };
export type Verdict = { isIn: true } | { isIn: false; why: string };

const ALIKE = 0.6;
const BAD_NEWS = /\b(error|invalid|already|fail(ed|ure)?|not|cannot|couldn.?t|can.?t|didn.?t|wrong|required|denied|expired|missing|duplicate)\b/i;

/** The words of a notice without what belongs to this one row, so "Asha was added" and "Ravi was added" are alike. */
function wordsOf(notice: string, cells: readonly string[]): Set<string> {
  const own = new Set(cells.flatMap((cell) => cell.split(/\s+/).map(loose)).filter(Boolean));
  return new Set(notice.split(/\s+/).map(loose).filter((word) => word && !own.has(word) && !/\d/.test(word)));
}
export function isAlike(notice: string, cells: readonly string[], shown: string, shownCells: readonly string[]): boolean {
  const [a, b] = [wordsOf(notice, cells), wordsOf(shown, shownCells)];
  const all = a.union(b).size;
  return BAD_NEWS.test(notice) === BAD_NEWS.test(shown) && (all === 0 || a.intersection(b).size / all >= ALIKE);
}

export const isBadNews = (notice: string) => BAD_NEWS.test(notice);

/** Addresses often have the number of the new entry in them. */
const shapeOf = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/gi, "#").replace(/\/$/, "");
export const isSamePath = (a: string, b: string) => shapeOf(a) === shapeOf(b);

/** Compares the page with how the user's own row ended. Null while there is nothing to tell yet. */
export function judge(before: PageState, now: PageState, end: Ending, cells: readonly string[], shownCells: readonly string[]): Verdict | null {
  const hasMoved = now.page !== before.page || now.path !== before.path || now.typed < before.typed;
  const news = now.notices.filter((notice) => hasMoved || !before.notices.includes(notice));
  const good = end.notice ? news.find((notice) => isAlike(notice, cells, end.notice, shownCells)) : undefined;
  if (good && isSamePath(now.path, end.path)) return { isIn: true };
  const bad = news.find((notice) => BAD_NEWS.test(notice) && !before.notices.includes(notice));
  if (bad) return { isIn: false, why: bad };
  // A page that emptied its form after saving calls the empty fields wrong too.
  const wasEmptied = now.page === before.page && now.typed < before.typed;
  if (now.invalid && !wasEmptied) return { isIn: false, why: now.invalid };
  // The user's own row ended without a word, so arriving at the same place is all there is to go by.
  return !end.notice && hasMoved && isSamePath(now.path, end.path) ? { isIn: true } : null;
}

/** What the page said once the user's row was sent, leaving out what it said all along. */
export function endingOf(path: string, saw: readonly { text: string; isAfter: boolean }[]): Ending {
  const old = new Set(saw.filter(({ isAfter }) => !isAfter).map(({ text }) => text));
  return { path, notice: saw.findLast(({ text, isAfter }) => isAfter && !old.has(text))?.text ?? "" };
}
