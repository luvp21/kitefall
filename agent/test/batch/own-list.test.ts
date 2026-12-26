import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { matchChoices } from "../../src/batch/choices.ts";
import { asTable } from "../../src/batch/list.ts";
import { createOwnList } from "../../src/batch/own-list.ts";
import { mentionsList } from "../../src/batch/list-first.ts";
import { asShown } from "../../src/batch/own-window.ts";
import type { Rows } from "../../src/batch/typing.ts";
import { type Chrome, openChrome } from "../../src/browser.ts";
import type { nextMove } from "../../src/sarvam.ts";
import type { Surface } from "../../src/surface.ts";
import { CHROME } from "../../src/system.ts";
import type { Question } from "../../src/worker.ts";

const PORT = 4759;
const HOST = `127.0.0.1:${PORT}`;
const agent = join(import.meta.dirname, "../..");
const office = spawn(process.execPath, [join(agent, "practice/site.ts")], { env: { ...process.env, PRACTICE_PORT: String(PORT) }, stdio: ["ignore", "pipe", "inherit"] });
/** Enough to have a number in it that the office already knows. */
const LINES = 15;
const table = asTable((await readFile(join(agent, "practice/students.csv"), "utf8")).trim().split("\n").slice(0, LINES).map((line) => line.split(",")));
const signal = new AbortController().signal;
let chrome: Chrome, profile: string;
before(async () => {
  await once(office.stdout, "data");
  profile = await mkdtemp(join(tmpdir(), "kitefall-list-"));
  chrome = await openChrome({ chromePath: CHROME, profile, headless: true, allowedLocal: [HOST], screen: { width: 1920, height: 1080 }, readFile: async (url) => `the file ${url}`, onClose: () => {} });
});
after(async () => { await chrome.close(); office.kill(); await rm(profile, { recursive: true, force: true }); });

/** What the model would say about the two columns that are written differently on the page. */
const PAIRS: Record<string, { column: string; pairs: { entry: string; option: string }[] }> = {
  Gender: { column: "M/F", pairs: [{ entry: "F", option: "Female" }, { entry: "M", option: "Male" }] },
  Course: { column: "Branch", pairs: [["CSE", "Computer Science and Engineering"], ["Mech", "Mechanical Engineering"], ["EE", "Electrical Engineering"], ["Civil", "Civil Engineering"]].map(([entry, option]) => ({ entry, option })) },
};
const think: typeof nextMove = async (_model, messages) => {
  const [, args] = Object.entries(PAIRS).find(([field]) => messages.at(-1)!.content!.includes(field))!;
  return { move: { id: "1", name: "match", args }, text: "", tokens: 0 };
};

/** Does what the agent does with its tools: looks at the page, and uses the numbers it sees there. */
async function typeFirst(surface: Surface, isSaved = true) {
  const numberOf = async (name: string) => Number(new RegExp(`\\[(\\d+)\\] \\S+ ${name}`).exec(await surface.read())?.[1]);
  const [first, last] = table.rows[0][1].split(" ");
  for (const [name, value] of [["First name", first], ["Last name", last], ["Date of birth", "2005-05-08"], ["Mobile number", "9000010000"], ["Session", "2026-27"]]) await surface.fill(await numberOf(name), value);
  await surface.choose(await numberOf("Gender"), "Female");
  await surface.choose(await numberOf("Course"), "Computer Science and Engineering");
  if (isSaved) assert.equal(await surface.press("click", await numberOf("Save student"), true), true);
}
type Set = { surface: Surface; answer?: string; before?: Rows | null };
function openDesk({ surface, answer = "yes", before = null }: Set) {
  const asked: Question[] = [];
  const saved: string[] = [];
  let rows: Rows | null = null;
  const list = createOwnList({
    folder: "/none", language: "English", signal, before, getWindow: async () => surface.list, read: async () => ({ ...table, left: 0, sent: 0 }),
    match: (pattern, list, stop) => matchChoices(pattern, list, stop, think), save: async (path, content) => { saved.push(content); return path; },
    report: { step: () => {}, rows: (now) => { rows = now; }, ask: async (question) => { asked.push(question); return answer; } },
  });
  return { list, asked, saved, rows: () => rows?.rows ?? [] };
}
const onRegister = async () => (await (await fetch(`http://${HOST}/students.json`)).json() as Record<string, string>[]);

test("the agent types one row, and after one yes the whole list is in", async () => {
  const { surface } = await chrome.openWindow(0);
  await surface.open(`http://${HOST}/students/new`);
  const { list, asked, saved, rows } = openDesk({ surface });
  assert.match(await list.begin("Attached/students.csv"), new RegExp(`${table.rows.length} rows[^]*Student name: Asha Rao`));
  assert.equal(list.size(), table.rows.length);
  await typeFirst(surface);
  const told = await list.typeRest();
  assert.equal(asked[0].text, `Type the other ${table.rows.length - 1} rows of “students” into ${HOST.split(":")[0]} the same way`);
  assert.match(asked[0].detail ?? "", /First name: from Student name, only the first word[^]*Session: always 2026-27/);
  const register = await onRegister();
  const wentIn = rows().filter(({ state }) => state === "in").length;
  assert.equal(register.length, wentIn, told);
  assert.deepEqual(rows().filter(({ state }) => state === "left").map(({ label }) => label), ["Imran Patil"], told);
  assert.deepEqual(register[1], { first: "Ravi", last: "Das", gender: "Male", course: "Civil Engineering", born: "2005-03-16", phone: "9000010137", hostel: "Yes", session: "2026-27" });
  assert.equal(new Set(register.map(({ phone }) => phone)).size, register.length);
  assert.match(saved[0], /Asha Rao.*Typed by Kitefall/);
  assert.match(await list.typeRest(), /typed already/);
  // Once it is over, a form needs its own yes again.
  await typeFirst(surface, false);
  const save = Number(/\[(\d+)\] button Save student/.exec(await surface.read())?.[1]);
  assert.equal(await surface.press("click", save, false), false);
});

test("a no leaves only the first row, and what is not saved can't be repeated", async () => {
  const before = (await onRegister()).length;
  const { surface } = await chrome.openWindow(1);
  await surface.open(`http://${HOST}/students/new`);
  const { list, asked, rows } = openDesk({ surface, answer: "no" });
  assert.match(await list.typeRest(), /open_list first/);
  await list.begin("students.csv");
  await typeFirst(surface, false);
  assert.match(await list.typeRest(), /isn’t saved yet/);
  assert.equal(asked.length, 0);
  await list.begin("students.csv");
  await surface.open(`http://${HOST}/students/new`);
  await typeFirst(surface);
  assert.match(await list.typeRest(), /already in use by Asha Rao[^]*refused the row/);
  assert.equal(asked.length, 0);
  assert.match(await list.typeRest(), /said NO/);
  assert.deepEqual([(await onRegister()).length, rows().length], [before, 0]);
});

test("rows that are in already are skipped, and a list is noticed in the user's words", async () => {
  const { surface } = await chrome.openWindow(2);
  await surface.open(`http://${HOST}/students/new`);
  const { list } = openDesk({ surface });
  assert.match(await list.begin("students.csv", 1), new RegExp(`has ${table.rows.length - 1} rows[^]*The next row:[^]*Student name: Ravi Das`));
  assert.match(await list.begin("students.csv", table.rows.length), /no other rows/);
  await list.stop();
  assert.deepEqual(["Enter Attached/a.csv", "Enter the marks from Attached/photo 1.jpg", "Fill it in with Attached/photo.jpg", "Order a pizza"].map(mentionsList), [true, true, false, false]);
});

test("a list that was cut off is never typed from the start again", async () => {
  const row = (label: string, state: "in" | "todo") => ({ label, state, why: "" });
  const { list } = openDesk({ surface: { list: undefined } as Surface, before: { id: "1", name: "students", site: `http://${HOST}`, yoursMs: 0, rows: [row("Asha", "in"), row("Ravi", "todo")] } });
  assert.match(await list.begin("students.csv"), /1 of 2 rows went in[^]*missing: Ravi/);
});

test("only what the page said after the last press counts as its answer", () => {
  const press = { kind: "press" as const, target: { tag: "button", type: "submit", role: "", label: "Save", name: "", nth: 0 }, value: "", options: [], url: "https://a.example/new", isUntouched: false };
  assert.deepEqual(asShown([{ saw: "Welcome", at: 1000 }, { step: press, at: 3000 }, { saw: "Saved", at: 3500 }], "/new"), { steps: [press], path: "/new", tookMs: 2500, saw: [{ text: "Welcome", isAfter: false }, { text: "Saved", isAfter: true }] });
});
