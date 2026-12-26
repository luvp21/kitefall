import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { request } from "node:http";
import { after, before, test } from "node:test";
import { CannotRepeat } from "../src/batch/pattern.ts";
import { createEveryday } from "../src/everyday.ts";
import { createBridge, extensionId, extensionVersion } from "../src/handed-tab.ts";
import { createControl } from "../src/server.ts";
import { createTasks } from "../src/tasks.ts";

const PORT = 4791;
const base = `http://127.0.0.1:${PORT}`;
const shown: string[] = [];
const answered: string[] = [];
const opened: string[] = [];
const putAway: number[] = [];
const settled: [string, boolean][] = [];
const forgotten: string[] = [];
const page = { url: "https://example.com/", title: "Example", by: "", why: "", seconds: null, doneAt: null };
const settings = { isInMyChrome: false, isVoiceOn: false, checkInAt: "", weekGoal: 0, treat: "", isRemembering: true, writing: "" };
const ringing = { language: "English" as const, id: "r1", title: "Mumma ko call", details: "", person: "Mumma", at: 0, mood: "asking" as const, isListening: false, number: null, message: "", round: 0, moment: null, step: null, moves: [], putOffDays: 0 };
const tasks = createTasks(async ({ title }, report) => { report.step("file", "Writing a.txt"); report.list([page]); return { isDone: true, summary: "ok", details: "", files: title === "Deck" ? ["Made/deck (1).pptx", "gone.pdf"] : ["a.txt"] }; }, () => {});
const LIST_ID = "7d8f7a0e-6a51-4f0f-9a53-0c1f3f1f2a10";
const reachedPlans: string[] = [];
const given: [string, readonly string[]][] = [];
const kept: [string, number][] = [];
const desk = {
  open: async (file: string) => { if (file.includes("empty")) throw new Error("No list with at least two rows was found in there"); return { id: LIST_ID, name: "students", headers: ["Name"], rows: [["Asha"], ["Ravi"]], left: 0, sent: 0 }; },
  learn: async () => { throw new CannotRepeat("Nothing was typed yet."); }, start: () => 1,
};
const everyday = createEveryday({ bridge: () => createBridge(() => false), launch: async () => {}, holdMs: 30 });
const control = await createControl({
  give: async (text, _, files) => { given.push([text, files]); tasks.add([{ title: text, details: text }], { said: text }); return { now: [text], later: [] }; }, attach: async (name, data) => { kept.push([name, data.length]); return `Attached/${name}`; }, later: { list: () => [], remove: () => {} }, page: async () => null,
  settings: { get: () => settings, set: async (update) => ({ ...settings, ...update }) }, ring: { get: () => ringing, answer: async ({ kind }) => { answered.push(kind); return true; }, saveNumber: async (number) => number.length > 9 }, tandem: { get: () => null, start: async () => ({ now: [], later: [] }), again: () => {}, break: () => {}, stop: () => {} }, lift: { get: () => null, start: () => {}, done: () => {}, ask: () => {}, answer: () => {}, stop: () => {} }, mine: { list: () => [], skipped: () => [], all: () => [], set: async (list) => list, add: async (item) => [item] },
  tell: (task, text) => tasks.tell(task, text), learned: { list: async () => ({ ways: [], knowHow: [] }), settle: async (task, isKept) => { settled.push([task, isKept]); return true; }, forgetWay: async (way) => { forgotten.push(way); }, forgetKnowHow: async (name) => { forgotten.push(name); }, introduce: async (text) => ({ facts: [text], noted: [] }) },
  arrival: { get: () => ({ at: 5, sent: [{ text: "papa ka bill", sentAt: 1, taskIds: [], isSorted: false }] }), putAway: () => { putAway.push(1); } },
  moments: { meet: () => {}, sites: () => [{ id: "plan", site: "youtube.com" }], opened: (plan) => { reachedPlans.push(plan); return true; } }, port: PORT, tasks, bridge: createBridge(() => false), everyday, desk, machine: async () => ({ phone: null, cpu: 1, memoryGb: 1, totalGb: 2, cores: 2, canRunCommands: true, isExtensionOld: false, system: "ubuntu" as const }),
  shot: async (id) => (id === "known" ? Buffer.from("jpg") : null), showFile: async (file) => { shown.push(file); return true; }, findFile: async (file) => (file.startsWith("Made/") ? fileURLToPath(new URL(`../package.json`, import.meta.url)) : null), openList: async ({ list }) => { opened.push(...(list ?? []).map(({ url }) => url)); return true; },
});
let id = "";
before(async () => { [id] = tasks.add([{ title: "A", details: "b" }], { said: "do a" }); await control.start(); });
after(() => control.stop());

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
/** fetch tidies a path before sending it, so odd ones go out raw. */
const rawStatus = (path: string, headers = {}) => new Promise((done, fail) => { request({ host: "127.0.0.1", port: PORT, path, headers }, (response) => { response.resume(); done(response.statusCode); }).on("error", fail).end(); });

test("sends steps only when a finished task is opened", async () => {
  const events = await fetch(`${base}/api/events`);
  const reader = events.body?.getReader();
  const first = new TextDecoder().decode((await reader?.read())?.value);
  await reader?.cancel();
  const [listed] = JSON.parse(first.split("data: ")[1].split("\n")[0]);
  assert.deepEqual([listed.steps, listed.stepCount], [[], 1]);
  const opened = await (await fetch(`${base}/api/task?id=${id}`)).json();
  assert.equal(opened.steps[0].text, "Writing a.txt");
  assert.equal((await fetch(`${base}/api/task?id=nope`)).status, 404);
});

test("whoever opens the board sees what waited for the laptop, and can put it away", async () => {
  assert.equal(control.isBoardOpen(), false);
  const events = await fetch(`${base}/api/events`);
  const reader = events.body?.getReader();
  let text = "";
  while (reader && !text.includes("event: arrival")) text += new TextDecoder().decode((await reader.read()).value);
  assert.match(text, /event: arrival\ndata: .*papa ka bill/);
  assert.equal(control.isBoardOpen(), true);
  await reader?.cancel();
  assert.deepEqual(await (await post("/api/put-away", {})).json(), { ok: true });
  assert.equal(putAway.length, 1);
});

test("shows only files that the task itself made", async () => {
  assert.deepEqual(await (await post("/api/show-file", { id, file: "a.txt" })).json(), { ok: true });
  assert.deepEqual(await (await post("/api/show-file", { id, file: "../../.ssh/id" })).json(), { ok: false });
  assert.deepEqual(shown, ["a.txt"]);
});

test("a job that is over can't be told anything more, and only one that was cut off carries on", async () => {
  assert.deepEqual(await (await post("/api/tell", { id, text: "Under 500" })).json(), { ok: false });
  assert.deepEqual(await (await post("/api/carry-on", { id })).json(), { ok: false });
  assert.equal((await post("/api/tell", { id, text: " " })).status, 400);
});

test("keeps or drops a habit, and forgets what was learned", async () => {
  assert.deepEqual(await (await post("/api/way", { id, isKept: true })).json(), { ok: true });
  assert.equal((await post("/api/way", { id, isKept: "yes" })).status, 400);
  await post("/api/forget-way", { id });
  await post("/api/forget-know-how", { name: "bank-summary" });
  assert.deepEqual([settled, forgotten], [[[id, true]], [id, "bank-summary"]]);
  assert.deepEqual(await (await fetch(`${base}/api/learned`)).json(), { ways: [], knowHow: [] });
});

test("ticks a page of a list, and opens the list again", async () => {
  assert.deepEqual(await (await post("/api/listed", { id, index: 0, isDone: true })).json(), { ok: true });
  assert.ok(tasks.list()[0].list?.[0].doneAt);
  assert.deepEqual(await (await post("/api/listed", { id, index: 4, isDone: true })).json(), { ok: false });
  assert.deepEqual(await (await post("/api/open-list", { id })).json(), { ok: true });
  assert.deepEqual(await (await post("/api/open-list", { id: "nope" })).json(), { ok: false });
  assert.deepEqual(opened, [page.url]);
});

test("refuses other websites, other names for this laptop and paths outside the app", async () => {
  assert.equal((await post("/api/forget", { ids: [id] }, { Origin: "https://evil.example" })).status, 403);
  assert.equal(await rawStatus("/api/task?id=" + id, { Host: "evil.example" }), 403);
  for (const path of ["/assets/../../src/main.ts", "/assets/..%2f..%2fpackage.json", "/assets/.env", "/../package.json"]) assert.equal(await rawStatus(path), 404, path);
  assert.equal(tasks.list().length, 1);
});

test("the extension can give orders, and only it can open a panel", async () => {
  const origin = `chrome-extension://${await extensionId()}`;
  assert.equal((await post("/api/panel", { panel: "w" }, { Origin: origin })).status, 200);
  assert.equal((await post("/api/panel", { panel: "w" })).status, 400);
  assert.equal((await post("/api/lift", { order: "done" })).status, 200);
  assert.equal((await post("/api/lift", { order: "answer", text: " " })).status, 400);
});

test("only the reminder on the screen can be answered", async () => {
  assert.deepEqual(await (await post("/api/ring", { id: "old", kind: "call" })).json(), { ok: false });
  assert.deepEqual(await (await post("/api/ring", { id: "r1", kind: "call" })).json(), { ok: true });
  assert.equal((await post("/api/ring", { id: "r1", kind: "explode" })).status, 400);
  assert.equal((await post("/api/ring", { id: "r1", number: "12" })).status, 400);
  assert.deepEqual(answered, ["call"]);
});

test("takes a goal for the week, and refuses one that makes no sense", async () => {
  assert.equal((await post("/api/settings", { weekGoal: 5, treat: "Biryani" })).status, 200);
  assert.equal((await post("/api/settings", { weekGoal: -1 })).status, 400);
  assert.equal((await fetch(`${base}/sky`)).status, (await fetch(`${base}/tasks`)).status);
});

test("forgets a task when asked", async () => {
  await post("/api/forget", { ids: [id] });
  assert.equal(tasks.list().length, 0);
});

test("only the extension hears which sites are waited for, or says that one was opened", async () => {
  const Origin = `chrome-extension://${await extensionId()}`;
  for (const headers of [{}, { Origin: base }] as Record<string, string>[]) {
    assert.equal((await post("/api/sites", {}, headers)).status, 400);
    assert.equal((await post("/api/opened", { id: "plan" }, headers)).status, 400);
  }
  assert.deepEqual(reachedPlans, []);
  assert.deepEqual(await (await post("/api/sites", {}, { Origin })).json(), [{ id: "plan", site: "youtube.com" }]);
  assert.equal((await post("/api/opened", { id: "plan" }, { Origin })).status, 200);
  assert.deepEqual(reachedPlans, ["plan"]);
});

test("takes a file from the board, and hands it to the job", async () => {
  const send = (name: string, headers: Record<string, string> = {}, body = "abc") => fetch(`${base}/api/file`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(name), ...headers }, body });
  assert.deepEqual(await (await send("बिल.pdf")).json(), { file: "Attached/बिल.pdf" });
  assert.deepEqual(kept.at(-1), ["बिल.pdf", 3]);
  assert.equal((await send("run.sh")).status, 400);
  assert.equal((await send("bill.pdf", { "Content-Type": "text/plain" })).status, 400, "a page elsewhere could send this without being asked");
  assert.equal((await send("bill.pdf", { Origin: "https://evil.example" })).status, 403);
  await post("/api/tasks", { text: "", files: ["Attached/बिल.pdf"] });
  assert.deepEqual(given.at(-1)?.[1], ["Attached/बिल.pdf"]);
  assert.match(given.at(-1)?.[0] ?? "", /^Read this/);
  for (const body of [{ text: "" }, { text: "read", files: ["../.env"] }, { text: "read", files: ["Attached/../.env"] }]) assert.equal((await post("/api/tasks", body)).status, 400);
});

test("only the extension can have a list typed, and it hears in plain words what is wrong", async () => {
  const ours = { Origin: `chrome-extension://${await extensionId()}` };
  const step = { kind: "fill", target: { tag: "input", type: "text", role: "", label: "Name", name: "", nth: 0 }, value: "Asha", options: [], url: "https://college.example/new" };
  const shownRow = { id: LIST_ID, steps: [step], saw: [], path: "/new", tookMs: 900 };
  const tab = { panel: "window-1", tabId: 1, site: "https://college.example" };
  for (const [path, body] of [["/api/list", { file: "Attached/a.xlsx" }], ["/api/shown", shownRow], ["/api/rows", { id: LIST_ID, tab }]] as const) assert.equal((await post(path, body)).status, 400, path);
  assert.equal((await (await post("/api/list", { file: "Attached/a.xlsx" }, ours)).json()).rows.length, 2);
  assert.deepEqual(await (await post("/api/rows", { id: LIST_ID, tab }, ours)).json(), { added: 1 });
  const refused = await post("/api/shown", shownRow, ours);
  assert.deepEqual([refused.status, (await refused.text()).includes("Nothing was typed yet.")], [400, true]);
  assert.match(await (await post("/api/list", { file: "Attached/empty.csv" }, ours)).text(), /at least two rows/);
  assert.equal((await post("/api/list", { file: "../secret.csv" }, ours)).status, 400);
});

test("only the extension can ask for work in the user's Chrome", async () => {
  assert.equal((await post("/api/everyday", { isOn: true })).status, 400);
  assert.equal((await post("/api/noted", { tabId: 1, saw: "x" })).status, 400);
  assert.equal(everyday.isHere(), false);
  const origin = `chrome-extension://${await extensionId()}`;
  assert.deepEqual(await (await post("/api/everyday", { isOn: true }, { origin })).json(), []);
  const old = async () => ((await (await post("/api/everyday", { isOn: true, version: "0.0.1" }, { origin })).json()) as { name: string }[]).map(({ name }) => name);
  assert.equal(everyday.isOld(), true, "the first extensions never said which one they are");
  assert.deepEqual([await old(), await old()], [["renew"], []], "an older extension starts again once");
  assert.equal(everyday.isOld(), true, "and the board goes on saying so if that didn't help");
  await post("/api/everyday", { isOn: true, version: await extensionVersion() }, { origin });
  assert.equal(everyday.isOld(), false);
  assert.equal(everyday.isHere(), true);
  await post("/api/everyday", { isOn: false }, { origin });
  assert.equal(everyday.isHere(), false);
});

test("a finished file can be downloaded, and nothing else of the work folder can", async () => {
  const [made] = tasks.add([{ title: "Deck", details: "Deck" }], { said: "make a deck" });
  while (!tasks.list().find((task) => task.id === made)?.result) await new Promise((done) => setTimeout(done, 5));
  const ask = (id: string, file: string) => fetch(`${base}/api/made?${new URLSearchParams({ id, file })}`);
  const answer = await ask(made, "Made/deck (1).pptx");
  assert.equal(answer.status, 200);
  assert.match(answer.headers.get("content-disposition") ?? "", /^attachment; filename\*=UTF-8''package\.json$/);
  assert.equal(answer.headers.get("content-type"), "application/octet-stream");
  assert.match(await answer.text(), /"kitefall-agent"/);
  assert.deepEqual([(await ask(made, "gone.pdf")).status, (await ask(made, "Made/other.txt")).status, (await ask("nobody", "Made/deck (1).pptx")).status], [404, 404, 404]);
});
