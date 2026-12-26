import type { Reporter, Result } from "../worker.ts";
import type { Language } from "../language.ts";
import { matchChoices } from "./choices.ts";
import { endingOf, isBadNews } from "./ending.ts";
import { hostOf, nameOfList } from "./desk.ts";
import { type List, readList } from "./list.ts";
import type { ListWindow, Watch } from "./own-window.ts";
import { CannotRepeat, type Table } from "./pattern.ts";
import type { Review } from "./plan.ts";
import { type Ready, type Rows, type Save, freshRows, learnRow, typeRows } from "./typing.ts";

const READ_MS = 5 * 60_000;
/** After this many rows that taught nothing, the user shows it themselves. */
const MOST_TRIES = 2;
const NO_ROW_BY_ROW = "Never type the rows one by one yourself: that is slow, and mistakes go unseen.";

type Options = {
  folder: string; language: Language; report: Pick<Reporter, "rows" | "step" | "ask">; signal: AbortSignal; save: Save;
  getWindow: () => Promise<ListWindow | undefined>; /** From before Kitefall was closed in the middle of this job. */ before: Rows | null;
  read?: typeof readList; match?: typeof matchChoices;
};

const describeRow = ({ headers, rows }: Table) => headers.map((header, index) => `${header}: ${rows[0][index] || "(empty)"}`).join("\n");

const LIST_FILE = /[^\s"“”]\.(csv|tsv|xlsx?|ods)\b/i;
/** A photo may show anything, so there the words have to say it is a list. */
const PICTURE = /[^\s"“”]\.(jpe?g|png|webp|heic|pdf|docx)\b/i;
const LIST_WORDS = /\b(list|register|rows|marks|entries|table|all (the |these |those )?\p{L}+s)\b/iu;
/** Told once, before the first field of a form is filled. Rows typed before the list is open teach nothing. */
export const LIST_FIRST = "Not typed yet. The user gave you a list. If its rows each have to go into this form, call open_list first, and then type the first row: the rest is typed for you. If this form is about something else, type it again.";
export const mentionsList = (words: string) => LIST_FILE.test(words) || (PICTURE.test(words) && LIST_WORDS.test(words));

/** What the user reads before they say yes to all the other rows. */
export function describeReview({ pairs, same, left, unused }: Review): string {
  return [
    ...pairs.map(({ place, column, how, example }) => `${place}: from ${column}${how ? `, ${how}` : ""}${example ? `. Next: ${example}` : ""}`),
    ...same.map(({ place, value }) => `${place}: always ${value || "empty"}`),
    ...left.map(({ label, why }) => `Left for you: ${label}. ${why}`),
    ...(unused.length > 0 ? [`Not used: ${unused.join(", ")}`] : []),
  ].join("\n");
}

/** A whole list for a website: the agent types the first row, and once the user has said yes the others are typed without any model. */
export function createOwnList({ folder, language, report, signal, save, getWindow, before, read = readList, match = matchChoices }: Options) {
  let open: { path: string; skipped: number; name: string; list: List } | null = null;
  let failures = 0;
  let watch: Watch | null = null;
  let result: Result | null = null;
  /** What the page said that may have been a refusal. The agent is asked about it once. */
  let doubted = "";
  const stopWatching = async () => { const last = watch; watch = null; await last?.stop().catch(() => { /* The window may be closed already. */ }); };

  /** `skipped` rows from the top are on the website already. */
  async function begin(path: string, skipped = 0): Promise<string> {
    if (result) return "The list is typed already. Finish now.";
    const wentIn = before?.rows.filter(({ state }) => state === "in").length ?? 0;
    if (before && wentIn > 0) {
      const missing = before.rows.filter(({ state }) => state !== "in").map(({ label }) => label);
      return `${wentIn} of ${before.rows.length} rows went in before Kitefall was closed. Typing the list again would enter those twice, so it was not opened. Finish with is_done false, and tell the user which rows are missing: ${missing.join(", ")}.`;
    }
    const window = await getWindow();
    if (!window) return "This only works in your own Chrome window.";
    if (open?.path !== path || open.skipped !== skipped) {
      report.step("file", `Reading the list in ${nameOfList(path)}`);
      const list = await read(folder, path, { signal: AbortSignal.any([signal, AbortSignal.timeout(READ_MS)]), onSending: (pages) => report.step("file", `Sarvam is looking at ${pages === 1 ? "the page" : `${pages} pages`}`) });
      const rest = { ...list, rows: list.rows.slice(skipped) };
      if (rest.rows.length === 0) return "The list has no other rows. Finish now.";
      open = { path, skipped, name: nameOfList(path), list: rest };
    }
    await stopWatching();
    watch = await window.watch();
    const { list } = open;
    return `The list has ${list.rows.length} rows${list.left > 0 ? `, and ${list.left} more that don't fit and are left out` : ""}. Every place you type in and press from now on is noted.\n${skipped > 0 ? "The next row" : "The first row"}:\n${describeRow(list)}\n\nType exactly this row into the empty form on the page, every column that has a place there, then press the button that saves it. If the form needs something that isn't in the list, such as a class or a session, ask the user once. Press nothing that isn't needed for a row. When the page has saved it, call type_the_rest. ${NO_ROW_BY_ROW}`;
  }

  async function typeRest(): Promise<string> {
    if (result) return "The list is typed already. Finish now.";
    if (!open || !watch) return "Call open_list first, and type the first row.";
    const { name, list } = open;
    const shown = await watch.shown();
    const { notice } = endingOf(shown.path, shown.saw);
    if (isBadNews(notice) && notice !== doubted) {
      doubted = notice;
      return `The page answered: “${notice}”. If that means it refused the row, nothing can be repeated yet: put right what is wrong, or tell the user, and start again with open_list. Only if the row was saved after all, call type_the_rest again.`;
    }
    await stopWatching();
    let ready: Ready;
    try {
      ready = await learnRow(list, shown, match);
    } catch (cause) {
      if (!(cause instanceof CannotRepeat)) throw cause;
      failures += 1;
      if (failures < MOST_TRIES) return `It can't be repeated yet. ${cause.message}\nIf that row was not saved, call open_list again and type it once more, without extra presses. If it was saved, call open_list with skip ${open.skipped + 1} and type the next row instead. ${NO_ROW_BY_ROW}`;
      return `It still can't be repeated. ${cause.message}\nFinish with is_done false, and tell the user to open that page in their own Chrome and press "Type a whole list here" in the side panel. ${NO_ROW_BY_ROW}`;
    }
    const { review, pattern } = ready;
    if (review.count === 0) return "None of the other rows can be typed the same way. Finish with is_done false and say why.";
    const site = new URL(pattern.start).origin;
    const answer = await report.ask({ kind: "approve", text: `Type the other ${review.count === 1 ? "row" : `${review.count} rows`} of “${name}” into ${hostOf(site)} the same way`, detail: describeReview(review) });
    if (answer !== "yes") return "The user said NO. Only the first row is in. Don't type the others another way. Finish, or do what they ask.";
    const window = await getWindow();
    if (!window) throw new Error("The window is gone");
    const start: Rows = { id: crypto.randomUUID(), name, site, yoursMs: 0, rows: freshRows(ready, "in") };
    report.rows(start);
    result = await typeRows({ list, ready, start, page: window.typeIn(site), language, report, signal, save });
    return [
      result.summary, result.details, result.files.length > 0 && `What became of every row is in ${result.files[0]}. Give that file in finish.`,
      result.yourStep && `Put this in your_step: ${result.yourStep.text}`, `Finish now with is_done ${result.isDone}. Each row was checked against the page's own answer, so don't look again.`,
    ].filter(Boolean).join("\n");
  }

  return {
    begin, typeRest, stop: stopWatching,
    /** How many rows there are while the first one is being typed. */
    size: () => (watch && open ? open.list.rows.length : 0),
    isTyped: () => result !== null, isOpen: () => open !== null,
  };
}
