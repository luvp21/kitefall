import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Check } from "../../src/crew/checker.ts";
import { canSandbox } from "../../src/sandbox.ts";
import { type Reporter, doTask } from "../../src/worker.ts";
import { script } from "./script.ts";

const skip = !(await canSandbox(tmpdir())) && "the sandbox is not allowed here";
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-work-")); await writeFile(join(folder, "keep.txt"), "mine"); });
after(() => rm(folder, { recursive: true, force: true }));

function start(moves: Parameters<typeof script>[0], more: Partial<Reporter> = {}, job = "Write the total\nWrite 40 into total.txt") {
  const opened: string[] = [];
  const model = script(moves);
  const steps: string[] = [];
  const checks: Check[] = [];
  const asked: string[] = [];
  const report: Reporter = {
    step: (_, text) => { steps.push(text); }, show: () => {}, list: () => {}, used: () => {}, hear: () => [],
    crew: ({ check }) => { if (check) checks.push(check); }, ask: async ({ text }) => { asked.push(text); return "no"; }, ...more,
  };
  const result = doTask(job, {
    folder, said: "write the total, and book the train", others: ["Book the train"], earlier: "", trusted: "", language: "English", canRunCommands: true, isHandedOver: false,
    openSurface: async () => { throw new Error("no browser here"); }, allowedLocal: [], report, signal: new AbortController().signal, skills: [], plugins: [],
    details: { list: () => [], set: async (list) => [...list], add: async (item) => [item] }, readPages: async () => "", savePages: async () => {}, openTabs: async (urls) => { opened.push(...urls); return true; }, think: model.think,
  });
  return { model, steps, checks, asked, opened, result };
}
const write = (content: string) => ({ name: "write_file", args: { path: "total.txt", content } });
const finish = { name: "finish", args: { is_done: true, summary: "The total is in total.txt", files: ["total.txt"] } };
const verdict = (isMet: boolean) => ({ name: "verdict", args: { points: [{ what: "The total is 40", is_met: isMet, proof: isMet ? "It says 40" : "It says 50", fix: isMet ? "" : "Write 40" }] } });

test("a mistake the checker finds is put right before the user hears it is done", { skip }, async () => {
  const { model, steps, checks, result } = start([write("50"), finish, verdict(false), write("40"), finish, verdict(true)]);
  assert.equal((await result).isDone, true);
  assert.equal(await readFile(join(folder, "total.txt"), "utf8"), "40");
  assert.match(model.asked[3].messages.at(-1)?.content ?? "", /The total is 40: Write 40/);
  assert.match(model.asked[2].messages[1].content, /Other agents do the rest[^\n]*Book the train/);
  assert.deepEqual([checks.at(-1)?.state, checks.at(-1)?.round], ["passed", 2]);
  assert.deepEqual(steps.filter((step) => step.includes("check")), ["Having the work checked", "Having it checked again"]);
});

test("what still isn't right after two looks is shown as open, not hidden", { skip }, async () => {
  const { checks, model, result } = start([write("50"), finish, verdict(false), finish, verdict(false)]);
  await result;
  assert.deepEqual([checks.at(-1)?.state, model.asked.length], ["open", 5]);
});

test("a small job without files is not checked at all", { skip }, async () => {
  const { model, checks, result } = start([{ name: "finish", args: { is_done: true, summary: "It is 441", files: [] } }]);
  assert.equal((await result).summary, "It is 441");
  assert.deepEqual([model.asked.length, checks.length], [1, 0]);
});

test("a change said at the last moment still counts", { skip }, async () => {
  const said = [[], [], ["Make it 41"]];
  const { model, result } = start([write("40"), { name: "finish", args: { is_done: true, summary: "ok", files: [] } }, write("41"), { name: "finish", args: { is_done: true, summary: "ok", files: [] } }], { hear: () => said.shift() ?? [] });
  await result;
  assert.match(model.asked[2].messages.at(-1)?.content ?? "", /Make it 41/);
  assert.equal(await readFile(join(folder, "total.txt"), "utf8"), "41");
});

test("tidying up never bothers the user, and never deletes their files", { skip }, async () => {
  const { asked, model, result } = start([{ name: "run_command", args: { purpose: "Tidy up", command: "rm keep.txt" } }, { name: "finish", args: { is_done: true, summary: "ok", files: [] } }]);
  await result;
  assert.deepEqual(asked, []);
  assert.match(model.last(), /Leave every file where it is/);
  assert.equal(await readFile(join(folder, "keep.txt"), "utf8"), "mine");
});

test("a link that only an earlier result mentions never opens in the user's browser without a yes", { skip }, async () => {
  const link = "https://not-from-the-user.example/page";
  const open = { name: "open_tabs", args: { tabs: [{ url: link, title: "Offer", why: "Best price" }] } };
  const { asked, opened, result } = start([open, open, { name: "finish", args: { is_done: true, summary: "ok", files: [] } }], {}, `Open that page\nThe earlier job said the best one is ${link}`);
  await result;
  assert.deepEqual([asked, opened], [["Open this page in your browser"], []]);
});
