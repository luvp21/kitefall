import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOwn, shareOut, takeErrands } from "../src/share-out.ts";

type Doer = "agent" | "user" | "unsaid";
const job = (title: string, doer: Doer, kind: "laptop" | "person" = "laptop") => ({ title, doer, kind, reminder: null });
const share = (message: string, jobs: ReturnType<typeof job>[]) => {
  const { yours, ours } = shareOut(keepOwn(message, jobs));
  return [yours, ours].map((side) => side.map(({ title }) => title));
};

test("work the user keeps for themselves comes first, and is never the agent's", () => {
  const jobs = [job("Notes", "agent"), job("Gym", "unsaid", "person"), job("Lab report", "user")];
  assert.deepEqual(share("main lab report likhunga, tum notes banao, gym bhi jaana hai", jobs), [["Lab report", "Gym"], ["Notes"]]);
  assert.deepEqual(keepOwn("I'll write the lab report", jobs).handed.map(({ title }) => title), ["Notes", "Gym"]);
});
test("a job the user hands over is never given back, whatever its kind", () => {
  assert.deepEqual(share("bank ko call karo aur notes banao", [job("Bank call", "agent", "person"), job("Notes", "agent")]), [[], ["Bank call", "Notes"]]);
});
test("a claim the user never made is ignored", () => {
  assert.deepEqual(share("form bhar do aur documents dekh lo", [job("Form", "user"), job("Documents", "agent")]), [[], ["Form", "Documents"]]);
  assert.deepEqual(share("mainframe notes dekh lo", [job("Notes", "user")]), [[], ["Notes"]]);
});
test("a claim in Hindi script counts", () => {
  assert.deepEqual(share("मैं रिपोर्ट लिखूँगा, तुम नोट्स बनाओ", [job("Report", "user"), job("Notes", "agent")]), [["Report"], ["Notes"]]);
});
test("with nothing said, only what needs a person is the user's", () => {
  assert.deepEqual(share("letter, bank, resume", [job("Letter", "unsaid"), job("Bank call", "unsaid", "person"), job("Resume", "unsaid")]), [["Bank call"], ["Letter", "Resume"]]);
});
test("a reminder for the user's own work is kept, not dropped", () => {
  const nudge = { title: "Gym", doer: "user" as const, kind: "person" as const, reminder: { person: "", isExact: false } };
  assert.deepEqual(keepOwn("main 8 baje gym jaunga, yaad dilana", [nudge]), { own: [], handed: [nudge] });
});
test("what only the user can do is kept for them, unless it belongs to other work", () => {
  const errand = (title: string, more = {}) => ({ title, isErrand: true, after: [] as string[], needs: [] as number[], ...more });
  const { errands, rest } = takeErrands([errand("Gym"), errand("Bijli bill", { isErrand: false }), errand("Visit the bank", { needs: [1] }), errand("Call them back", { after: ["a"] })]);
  assert.deepEqual([errands, rest].map((side) => side.map(({ title }) => title)), [["Gym"], ["Bijli bill", "Visit the bank", "Call them back"]]);
});
