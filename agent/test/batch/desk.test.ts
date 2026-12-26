import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDesk } from "../../src/batch/desk.ts";
import { tellRows } from "../../src/batch/typing.ts";
import { readList } from "../../src/batch/list.ts";
import type { ShownStep } from "../../src/batch/pattern.ts";
import type { RowPage } from "../../src/handed-tab.ts";
import { canSandbox, run } from "../../src/sandbox.ts";
import { type Task, createTasks } from "../../src/tasks.ts";

const canJail = await canSandbox(tmpdir());
const tab = { panel: "window-1", tabId: 1, site: "https://college.example" };
const step = (kind: ShownStep["kind"], label: string, value = ""): ShownStep => ({ kind, target: { tag: "input", type: "text", role: "", label, name: "", nth: 0 }, value, options: [], url: "https://college.example/new", isUntouched: false });
const signal = new AbortController().signal;

test("a list becomes one job that shows every row, and leaves a sheet that says what went in", async () => {
  let name = "";
  let notices: string[] = [];
  const page: RowPage = {
    find: async () => ({ value: name, isTicked: false, options: [] }), put: async (_, value) => { name = value; return null; },
    tap: async () => { notices = [name === "Ravi, Jr" ? "Ravi is already there" : `${name} was added`]; name = ""; return null; },
    state: async () => ({ path: "/new", page: 1, typed: name ? 1 : 0, notices, invalid: "" }), open: async () => { notices = []; }, clear: async () => {},
  };
  const saved: string[] = [];
  let over: (task: Task) => void = () => {};
  const finished = new Promise<Task>((done) => { over = done; });
  const tasks = createTasks((task, report, stop) => desk.run(task, report, stop), ([task]) => { if (task?.endedAt) over(task); });
  const desk = createDesk({
    folder: "/none", bridge: { typeInTab: () => page }, add: tasks.add, save: async (path, content) => { saved.push(path, content); return path; },
    read: async () => ({ headers: ["Name"], rows: [["Asha"], ["Meera"], ["Ravi, Jr"], ["Tara"]], left: 0, sent: 0 }),
  });
  const { id } = await desk.open("Attached/students.xlsx");
  assert.throws(() => desk.start(id, tab), /no rows to do/);
  const review = await desk.learn(id, { steps: [step("fill", "Name", "Asha"), step("press", "Add")], saw: [{ text: "Asha was added", isAfter: true }], path: "/new", tookMs: 9000 });
  assert.equal(review.count, 3);
  assert.throws(() => desk.start(id, { ...tab, site: "https://other.example" }), /another website/);
  desk.start(id, tab);
  const { title, status, rows, result } = await finished;
  assert.deepEqual([title, status, rows?.yoursMs], ["Type “students” into college.example", "done", 9000]);
  assert.deepEqual(rows?.rows.map(({ state }) => state), ["yours", "in", "left", "in"]);
  assert.match(result?.summary ?? "", /^2 rows are in\. It took 1 s\. Left for you: Ravi, Jr\.$/);
  assert.equal(result?.yourStep?.text, "Type “Ravi, Jr” yourself");
  assert.deepEqual(saved, ["students, what went in.csv", "Name,Kitefall\nAsha,Typed by you\nMeera,Typed by Kitefall\n\"Ravi, Jr\",Left: Ravi is already there\nTara,Typed by Kitefall"]);
});

test("a list that stopped early is never called done", () => {
  const row = (state: "in" | "todo") => ({ label: "A", state, why: "" });
  const { isDone, summary } = tellRows([row("in"), row("todo")], { language: "English", tookMs: 4000, isStuck: true, files: [] });
  assert.deepEqual([isDone, summary], [false, "1 row is in. It took 4 s. 1 wasn’t started. The tab could no longer be reached."]);
});

test("reads a sheet, a text file and a photo of a list", { skip: !canJail }, async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-list-"));
  await writeFile(join(folder, "a.csv"), "\ufeffName;Fee\nAsha Rao;1200\n\"Shah; Ravi\";900\n");
  assert.deepEqual(await readList(folder, "a.csv", { signal, onSending: () => assert.fail("nothing may leave the laptop") }), { headers: ["Name", "Fee"], rows: [["Asha Rao", "1200"], ["Shah; Ravi", "900"]], left: 0, sent: 0 });
  const { code, output } = await run(folder, `python3 -c '
import datetime, openpyxl
from PIL import Image
book = openpyxl.Workbook(); sheet = book.active
for row in (["Admissions 2026"], ["Name", "Roll", "DOB", "Hidden"], ["Asha", 12.0, datetime.datetime(2004, 3, 12), "x"], ["Ravi", 13, datetime.date(2003, 11, 2), "y"]): sheet.append(row)
sheet.column_dimensions["D"].hidden = True
book.save("b.xlsx"); Image.new("RGB", (200, 200), "white").save("c.png")'`);
  assert.equal(code, 0, output);
  assert.deepEqual((await readList(folder, "b.xlsx", { signal, onSending: () => {} })).rows, [["Asha", "12", "2004-03-12"], ["Ravi", "13", "2003-11-02"]]);
  const photo = await readList(folder, "c.png", { signal, onSending: () => {}, scan: async () => ["Register\nName | Roll\nAsha | 12\nRavi | 13"] });
  assert.deepEqual([photo.headers, photo.rows.length, photo.sent], [["Name", "Roll"], 2, 1]);
  await assert.rejects(readList(folder, "c.png", { signal, onSending: () => {}, scan: async () => ["A letter, and no table"] }), /No list/);
});
