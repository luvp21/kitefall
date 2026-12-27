import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSkills, surelyNeeded } from "../src/skills.ts";

test("booking a ticket brings its skill along, and only asking about trains doesn't", async () => {
  const skills = await loadSkills();
  const needed = (task: string) => surelyNeeded(skills, task)?.name;
  for (const task of ["Book a train ticket on rail.example from Pune to Surat", "Buy 2 movie tickets for Friday", "Reserve two seats on the evening bus"]) assert.equal(needed(task), "tickets", task);
  for (const task of ["Which trains go from Pune to Surat today?", "Fill in the internship form", "Buy AA batteries and soap"]) assert.equal(needed(task), undefined, task);
});
