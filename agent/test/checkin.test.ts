import assert from "node:assert/strict";
import { test } from "node:test";
import { needsUser } from "../src/checkin.ts";
import { canKeep, carriesDetails } from "../src/details.ts";
import { type Work, createTasks } from "../src/tasks.ts";

const withStep: Work = async ({ title }) => ({ isDone: true, summary: "ok", details: "", files: [], yourStep: title === "No step" ? null : { text: "Sign it", minutes: 2, lastDate: null } });

test("keeps coming back about small steps until they are ticked, nearest date first", async () => {
  const tasks = createTasks(withStep, () => {});
  tasks.add([{ title: "Whenever", details: "x" }, { title: "No step", details: "x" }, { title: "Soon", details: "x", due: "2026-12-28", putOffDays: 21 }]);
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(needsUser(tasks.list()).map(({ title }) => title), ["Soon", "Whenever"]);
  const [soon] = needsUser(tasks.list());
  assert.equal(tasks.tickStep(soon.id, true), true);
  assert.deepEqual(needsUser(tasks.list()).map(({ title }) => title), ["Whenever"]);
  assert.equal(tasks.tickStep(tasks.list()[1].id, true), false, "there was nothing to tick");
});

test("never keeps secrets, and never lets contact details into an address", () => {
  for (const label of ["Password", "PAN", "Aadhaar number", "CVV"]) assert.equal(canKeep({ label }), false, label);
  const mine = [{ label: "Email", value: "asha@example.com" }, { label: "Phone", value: "+91 98765 43210" }, { label: "City", value: "Bhopal" }];
  for (const text of ["https://x.com/?e=asha%40example.com", "https://x.com/?p=919876543210"]) assert.ok(carriesDetails(text, mine), text);
  assert.ok(!carriesDetails("best dentist in Bhopal", mine));
  const site = [{ label: "College marks site", value: "https://marks.college.example/enter?class=5b" }];
  assert.ok(!carriesDetails("https://marks.college.example/enter?class=5b", site), "a saved website can be opened");
  assert.ok(carriesDetails("https://x.com/?from=https://marks.college.example/enter?class=5b", site), "but its address goes nowhere else");
});
