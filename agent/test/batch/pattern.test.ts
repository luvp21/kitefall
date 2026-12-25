import assert from "node:assert/strict";
import { test } from "node:test";
import { type ShownStep, findPattern, readDate, tidySteps, valueFor } from "../../src/batch/pattern.ts";

const step = (kind: ShownStep["kind"], label: string, value = "", more: Partial<ShownStep> = {}): ShownStep => ({ kind, target: { tag: "input", type: "text", role: "", label, name: "", nth: 0 }, value, options: [], url: "https://college.example/students/new", isUntouched: false, ...more });
const save = step("press", "Save student");
const list = {
  headers: ["Sr", "Student name", "Branch", "DOB", "Mobile", "Hostel"],
  rows: [["1", "Asha Rao", "Physics", "12 Mar 2004", "+91 90000 12345", "Yes"], ["2", "Ravi Kumar Shah", "Chemistry", "02/11/2003", "90000 54321", "No"], ["3", "Meera Nair", "Physics", "2004-07-01", "+91 90000 11111", ""]],
};
const shown = [step("fill", "First name", "Asha"), step("fill", "Last name", "Rao"), step("choose", "Course", "physics"), step("fill", "Date of birth", "2004-03-12"), step("fill", "Phone", "9000012345"), step("fill", "Session", "2026"), step("tick", "Needs hostel", "yes"), step("press", "Save student")];

test("finds the row that was done, and where every value came from", () => {
  const { shown: row, steps, start } = findPattern(shown, list);
  assert.equal(row, 0);
  assert.equal(start, "https://college.example/students/new");
  assert.deepEqual(steps.map(({ source }) => source), [{ column: 1, way: "first word" }, { column: 1, way: "last word" }, { column: 2, way: "as it is" }, { column: 3, way: "iso date" }, { column: 4, way: "last ten digits" }, { same: "2026" }, { column: 5, way: "as it is" }, null]);
  assert.deepEqual(steps.slice(0, 6).map(({ source }) => source && valueFor(source, list.rows[2])), ["Meera", "Nair", "Physics", "2004-07-01", "9000011111", "2026"]);
  assert.equal(valueFor({ column: 4, way: "last ten digits" }, list.rows[1]), "9000054321");
});

test("the row can be anywhere in the list", () => {
  assert.equal(findPattern([step("fill", "Name", "meera nair"), step("choose", "Course", "Physics"), save], list).shown, 2);
});

test("two columns with the same value are told apart by their names", () => {
  const same = { headers: ["Home city", "College city"], rows: [["Pune", "Pune"], ["Surat", "Delhi"]] };
  const { steps } = findPattern([step("fill", "City of the college", "x"), step("fill", "College city", "Pune"), step("fill", "Home city", "Pune"), save], same);
  assert.deepEqual(steps.map(({ source }) => source), [{ same: "x" }, { column: 1, way: "as it is" }, { column: 0, way: "as it is" }, null]);
});

test("only the last version of a corrected field counts", () => {
  const steps = [step("fill", "Name", "Ahsa"), step("fill", "Mobile", "1"), step("fill", "Name", "Asha Rao"), step("press", "Next"), step("fill", "Name", "again")];
  assert.deepEqual(tidySteps(steps).map(({ value }) => value), ["1", "Asha Rao", "", "again"]);
});

test("a choice in a menu follows the list, and an ordinary button doesn't", () => {
  const option = step("press", "Physics", "", { target: { tag: "div", type: "", role: "option", label: "Physics", name: "", nth: 0 } });
  const { steps } = findPattern([step("fill", "Name", "Asha Rao"), step("press", "Choose a course"), step("fill", "Find a course", "phy"), option, save], list);
  assert.deepEqual(steps.map(({ source }) => source), [{ column: 1, way: "as it is" }, null, { column: 2, way: "as it is" }, { column: 2, way: "as it is" }, null]);
});

test("what can't be repeated safely is refused", () => {
  assert.throws(() => findPattern([...shown, step("private", "Aadhaar number")], list), /private/);
  assert.throws(() => findPattern([...shown, step("press", "Pay now")], list), /payment/);
  assert.throws(() => findPattern([step("fill", "Name", "Somebody Else"), save], list), /None of the rows/);
  assert.throws(() => findPattern([step("fill", "Name", "Asha Rao"), step("press", "12"), save], list), /calendar/);
  assert.throws(() => findPattern([step("fill", "Name", "Asha Rao")], list), /isn’t saved yet/);
  assert.throws(() => findPattern([step("press", "Save")], list), /Nothing was typed/);
});

test("a box left alone still follows its column, and other fields left alone are ignored", () => {
  const alone = { isUntouched: true };
  const steps = [step("fill", "Name", "Ravi Kumar Shah"), step("tick", "Needs a hostel room", "no", alone), step("tick", "Send me offers", "no", alone), step("fill", "Notes", "", alone), step("private", "Password", "", alone), save];
  assert.deepEqual(findPattern(steps, list).steps.map(({ target, source }) => [target.label, source]), [["Name", { column: 1, way: "as it is" }], ["Needs a hostel room", { column: 5, way: "as it is" }], ["Save student", null]]);
});

test("a date is read with the day first, and a wrong one isn't read at all", () => {
  assert.deepEqual(["05/04/2004", "5-Apr-2004", "2004-04-05 00:00:00"].map(readDate), Array(3).fill([2004, 4, 5]));
  assert.deepEqual(["31/02/2004", "Physics", "04/2004"].map(readDate), [null, null, null]);
});
