import assert from "node:assert/strict";
import { test } from "node:test";
import type { nextMove } from "../../src/sarvam.ts";
import { matchChoices } from "../../src/batch/choices.ts";
import { type PageState, endingOf, judge } from "../../src/batch/ending.ts";
import { asTable, tableIn } from "../../src/batch/list.ts";
import { type ShownStep, findPattern } from "../../src/batch/pattern.ts";
import { planRows, reviewOf } from "../../src/batch/plan.ts";
import { type RowState, runRows } from "../../src/batch/run.ts";
import type { Found, RowPage } from "../../src/handed-tab.ts";

const step = (kind: ShownStep["kind"], label: string, value = "", options: string[] = []): ShownStep => ({ kind, target: { tag: "input", type: "text", role: "", label, name: "", nth: 0 }, value, options, url: "https://college.example/students/new", isUntouched: false });
const table = {
  headers: ["Name", "Sex", "DOB", "Notes"],
  rows: [["Asha Rao", "F", "12/03/2004", "x"], ["Ravi Shah", "M", "02/11/2003", ""], ["Meera Nair", "F", "soon", ""], ["Kabir Das", "M", "01/01/2004", ""], ["Tara Sen", "F", "09/09/2004", ""]],
};
const steps = [step("fill", "Full name", "Asha Rao"), step("choose", "Gender", "Female", ["Choose", "Female", "Male"]), step("fill", "Date of birth", "2004-03-12"), step("press", "Save")];
const says = (column: string, pairs: [string, string][]): typeof nextMove => async () => ({ move: { id: "1", name: "match", args: { column, pairs: pairs.map(([entry, option]) => ({ entry, option })) } }, text: "", tokens: 0 });
const signal = new AbortController().signal;
const learned = () => matchChoices(findPattern(steps, table), table, signal, says("Sex", [["F", "Female"], ["M", "Male"]]));

test("finds the column names below a title, and names columns that have none", () => {
  assert.deepEqual(asTable([["Batch of 2026"], [], ["Name", "Roll", ""], ["Asha", "1", ""], ["Ravi", "2"], ["Name", "Roll", ""]]), { headers: ["Name", "Roll"], rows: [["Asha", "1"], ["Ravi", "2"]] });
  assert.deepEqual(asTable([["Asha", "9000012345"], ["Ravi", "9000054321"]]).headers, ["Column A", "Column B"]);
  assert.deepEqual(tableIn("Class register\nName | Roll\nAsha | 1\nRavi | \nSigned by the teacher"), { headers: ["Name", "Roll"], rows: [["Asha", "1"], ["Ravi", ""]] });
  assert.deepEqual(tableIn("| Name | Roll |\n| --- | :---: |\n| Asha | 1 |\n| Ravi | - |"), { headers: ["Name", "Roll"], rows: [["Asha", "1"], ["Ravi", "-"]] });
});

test("matched choices count only if they fit the row the user did", async () => {
  const [, gender] = (await learned()).steps;
  assert.deepEqual(gender.source, { column: 1, way: "as it is", map: { F: "Female", M: "Male" } });
  const wrong = await matchChoices(findPattern(steps, table), table, signal, says("Sex", [["F", "Male"], ["M", "Female"]]));
  assert.deepEqual(wrong.steps[1].source, { same: "Female" });
  const madeUp = await matchChoices(findPattern(steps, table), table, signal, says("Sex", [["F", "Woman"]]));
  assert.deepEqual(madeUp.steps[1].source, { same: "Female" });
});

test("the review says where everything comes from, and which rows are left", async () => {
  const pattern = await learned();
  const review = reviewOf(pattern, table, planRows(pattern, table));
  assert.deepEqual(review.pairs.map(({ place, column, how, example }) => [place, column, how, example]), [["Full name", "Name", "", "Ravi Shah"], ["Gender", "Sex", "F is Female, M is Male", "Male"], ["Date of birth", "DOB", "as a date", "2003-11-02"]]);
  assert.deepEqual([review.shown, review.count, review.presses, review.unused], ["Asha Rao", 3, ["Save"], ["Notes"]]);
  assert.deepEqual(review.left, [{ label: "Meera Nair", why: "“soon” in DOB doesn’t fit the way you showed, as a date" }]);
});

const quiet: PageState = { path: "/students/new", page: 1, typed: 3, notices: [], invalid: "" };
test("a row counts only when the page answers like it did for the user's own row", () => {
  const end = endingOf("/students/new", [{ text: "Term ends in May", isAfter: false }, { text: "Asha Rao was added", isAfter: true }, { text: "Term ends in May", isAfter: true }]);
  assert.equal(end.notice, "Asha Rao was added");
  const look = (now: Partial<PageState>) => judge(quiet, { ...quiet, ...now }, end, table.rows[1], table.rows[0]);
  assert.deepEqual(look({ notices: ["Ravi Shah was added"] }), { isIn: true });
  assert.deepEqual(look({ notices: ["Ravi Shah was not added"] }), { isIn: false, why: "Ravi Shah was not added" });
  assert.deepEqual(look({ invalid: "Phone: too short" }), { isIn: false, why: "Phone: too short" });
  assert.equal(look({ notices: ["Asha Rao was added"] }), null);
  assert.equal(look({}), null);
  assert.deepEqual(judge(quiet, { ...quiet, page: 2, path: "/students/17", typed: 0 }, { path: "/students/9", notice: "" }, [], []), { isIn: true });
});

/** A small site: a form that saves on the same page, and refuses anyone called Kabir. */
function site({ refuses = "Kabir" } = {}) {
  let fields: Record<string, string> = {};
  let notices: string[] = [];
  let at = "";
  const saved: Record<string, string>[] = [];
  const opened: string[] = [];
  const page: RowPage = {
    find: async ({ label }): Promise<Found> => { at = label; return { value: fields[label] ?? "", isTicked: false, options: label === "Gender" ? ["Choose", "Female", "Male"] : [] }; },
    put: async (_, value) => { fields = { ...fields, [at]: value }; return null; },
    tap: async () => {
      const name = fields["Full name"];
      if (name.startsWith(refuses)) notices = [`${name} is already on the list`];
      else { saved.push(fields); fields = {}; notices = [`${name} was added`]; }
      return null;
    },
    state: async () => ({ path: "/students/new", page: 1, typed: Object.values(fields).filter(Boolean).length, notices, invalid: "" }),
    open: async (url) => { opened.push(url); fields = {}; notices = []; },
    clear: async () => {},
  };
  return { page, saved, opened };
}
const go = async ({ page }: Pick<ReturnType<typeof site>, "page">, goOn = async () => true, states: [number, RowState, string][] = []) => {
  const pattern = await learned();
  await runRows({ rows: planRows(pattern, table), shown: 0, start: pattern.start, end: { path: "/students/new", notice: "Asha Rao was added" }, page, signal, pace: { lookMs: 1, placeMs: 5, endMs: 20 }, told: { mark: (index, state, why = "") => states.push([index, state, why]), goOn } });
  return states.filter(([, state]) => state !== "doing");
};

test("types every other row, says why one didn't go in, and carries on clean", async () => {
  const college = site();
  assert.deepEqual(await go(college), [[1, "in", ""], [2, "left", "“soon” in DOB doesn’t fit the way you showed, as a date"], [3, "left", "Kabir Das is already on the list"], [4, "in", ""]]);
  assert.deepEqual(college.saved.map((row) => Object.values(row)), [["Ravi Shah", "Male", "2003-11-02"], ["Tara Sen", "Female", "2004-09-09"]]);
  assert.deepEqual(college.opened, ["https://college.example/students/new"]);
});

test("asks before it goes on if the very first row doesn't go in", async () => {
  const college = site({ refuses: "Ravi" });
  assert.deepEqual(await go(college, async () => false), [[1, "left", "Ravi Shah is already on the list"]]);
  assert.equal(college.saved.length, 0);
});

test("a tab that goes away in the middle of a row leaves a warning on that row", async () => {
  const { page } = site();
  const states: [number, RowState, string][] = [];
  await assert.rejects(go({ page: { ...page, tap: async () => { throw new Error("The tab did not answer"); } } }, undefined, states), /did not answer/);
  assert.deepEqual(states.at(-1), [1, "left", "It stopped in the middle of this one. Look on the page before you type it again."]);
});

test("a value the page writes its own way is fine, and one it changes is not", async () => {
  const states: [number, RowState, string][] = [];
  const written = (as: (value: string) => string) => {
    const { page } = site();
    let last = "";
    return { page: { ...page, put: async (action: "fill" | "choose", value: string) => { last = as(value); await page.put(action, last, true); return last === value ? null : `The field now has "${last}" instead`; } } };
  };
  await go(written((value) => value.replaceAll("-", "/")), undefined, states);
  assert.equal(states.find(([, state]) => state !== "doing")?.[1], "in");
  const cut = (await go(written((value) => value.slice(0, 5)))).at(0);
  assert.deepEqual([cut?.[1], cut?.[2]], ["left", "Full name: The field now has \"Ravi \" instead"]);
});
