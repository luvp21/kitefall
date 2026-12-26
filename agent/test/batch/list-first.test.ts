import assert from "node:assert/strict";
import { test } from "node:test";
import { createListFirst } from "../../src/batch/list-first.ts";

const JOB = "Enter the marks from the register on the college site\nAttached, in the work folder: Attached/register.jpg";
const guard = (task: string, { isAble = true, isOpen = false, isTyped = false } = {}) => createListFirst(task, { isAble, isOpen: () => isOpen, isTyped: () => isTyped });

test("a list for a website is opened with the tool for it, not read first", () => {
  const first = guard(JOB);
  assert.match(first.hint, /open_list/);
  assert.match(first.beforeReading("Attached/register.jpg") ?? "", /call open_list/);
  assert.match(first.beforeReading("cat /work/Attached/register.text.txt") ?? "", /call open_list/);
  assert.equal(first.beforeReading("ls /work"), null);
  assert.match(first.beforeTyping() ?? "", /open_list first/);
  assert.equal(first.beforeTyping(), null, "it is told once");
});

test("once the list is open, it is not looked at again before the rows are in", () => {
  assert.match(guard(JOB, { isOpen: true }).beforeReading("Attached/register.jpg") ?? "", /read already/);
  assert.equal(guard(JOB, { isOpen: true, isTyped: true }).beforeReading("Attached/register.jpg"), null);
});

test("it never stands in the way for good, or in other jobs", () => {
  const first = guard(JOB);
  const answers = Array.from({ length: 5 }, () => first.beforeReading("Attached/register.jpg"));
  assert.equal(answers.at(-1), null);
  assert.equal(guard("Add up all the marks in Attached/marks.csv").beforeReading("Attached/marks.csv"), null);
  assert.equal(guard("Order a pizza").hint, "");
  assert.equal(guard(JOB, { isAble: false }).beforeReading("Attached/register.jpg"), null);
});
