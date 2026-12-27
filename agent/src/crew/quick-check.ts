/** Amounts, times and numbers of trains, bills and receipts. A small count may be the agent's own. */
const FIGURE = /\d[\d,]*(?:[.:]\d+)?/g;
const FEWEST_DIGITS = 3;
const plain = (figure: string) => figure.replace(/[,:]/g, "").replace(/\.0+$/, "");
const figuresIn = (text: string) => (text.match(FIGURE) ?? []).map(plain);

/** Figures in an answer that stood nowhere in what the agent was given and has read, such as a price it got wrong. */
export function unseenFigures(answer: string, seen: string, thisYear = new Date().getFullYear()): string[] {
  const known = new Set([...figuresIn(seen), String(thisYear)]);
  return [...new Set(figuresIn(answer))].filter((figure) => figure.replace(".", "").length >= FEWEST_DIGITS && !known.has(figure));
}

type Answer = { request: string; summary: string; details: string; seen: string };
/**
 * For an answer without a file. A second agent takes half a minute and can't open what was behind a form. So first the figures are looked
 * for in what was read, and a quick model says whether anything asked for is missing. Only if both are fine is the slow look left out.
 */
export async function isPlainlyRight({ request, summary, details, seen }: Answer, answersAll: (request: string, answer: string) => Promise<boolean>): Promise<boolean> {
  const answer = `${summary}\n${details}`;
  return unseenFigures(answer, seen).length === 0 && answersAll(request, answer);
}
