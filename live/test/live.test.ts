import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { createLimit } from "../../server/src/limits.ts";
import { createApi } from "../src/api.ts";
import { type Task, jobOf } from "../src/job.ts";
import { type Kitefall, type Phone, readEvents, readPhone } from "../src/kitefall.ts";
import { LEFT_AFTER_MS, MOST_TASKS, VISIT_MS, createVisits } from "../src/visits.ts";

const task = (over: Partial<Task> = {}): Task => ({ id: "a", title: "Find a train", status: "working", note: { from: "laptop" }, steps: [{ kind: "web", text: "Opened erail.in", at: 1 }], startedAt: 1, endedAt: null, question: null, result: null, check: null, ...over });
type On = { onTasks: (tasks: readonly Task[]) => void; onPhone: (phone: Partial<Phone>) => void; onGone: () => void };

async function setUp(t: TestContext, { most = 2, newcomers = createLimit(100, 1), askers = createLimit(100, 1), key = undefined as string | undefined } = {}) {
  let time = 1_000_000;
  const started: (On & { calls: { path: string; body: any }[]; isStopped: boolean })[] = [];
  const visits = createVisits({
    most, now: () => time,
    start: async (on) => {
      const mine = { ...on, calls: [] as { path: string; body: any }[], isStopped: false };
      started.push(mine);
      const kitefall: Kitefall = {
        post: async (path, body) => { mine.calls.push({ path, body }); return Response.json(path === "/api/tasks" ? { added: 1, later: [], secret: "x" } : { ok: true }); },
        get: async (path) => { mine.calls.push({ path, body: null }); return new Response("picture"); },
        stop: async () => { mine.isStopped = true; },
      };
      return kitefall;
    },
  });
  const waiting: string[][] = [];
  const waitlist = { add: async (email: string, wants: string) => { waiting.push([email, wants]); return true; } };
  const api = createApi({ visits, newcomers, askers, key, waitlist });
  await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
  t.after(() => { api.closeAllConnections(); api.close(); });
  const origin = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  const post = async (path: string, body: object, cookie = "", type = "application/json") => {
    const answer = await fetch(origin + path, { method: "POST", headers: { "Content-Type": type, Cookie: cookie }, body: JSON.stringify(body) });
    return { status: answer.status, body: await answer.json() as any, cookie: answer.headers.get("set-cookie")?.split(";")[0] ?? "", rules: answer.headers.get("set-cookie") ?? "" };
  };
  const get = (path: string, cookie = "") => fetch(origin + path, { headers: { Cookie: cookie } });
  return { visits, started, waiting, post, get, pass: (ms: number) => { time += ms; } };
}

test("each visitor reaches only their own Kitefall", async (t) => {
  const { started, post, get } = await setUp(t);
  const [asha, ravi] = [await post("/visit", {}), await post("/visit", {})];
  assert.match(asha.rules, /HttpOnly; SameSite=Strict/);
  assert.notEqual(asha.cookie, ravi.cookie);
  started[0].onTasks([task()]);
  assert.equal((await get("/shot?id=a", asha.cookie)).status, 200);
  assert.equal((await get("/shot?id=a", ravi.cookie)).status, 404);
  assert.equal((await post("/stop", { id: "a" }, ravi.cookie)).status, 404);
  assert.equal((await get("/shot?id=a", "kitefall_visit=guess")).status, 410);
  assert.deepEqual((await (await get("/state", ravi.cookie)).json() as any).visit.jobs, []);
});

test("only the few orders of the page get through", async (t) => {
  const { started, post, get } = await setUp(t);
  const { cookie } = await post("/visit", {});
  assert.equal((await post("/visit", {}, cookie)).body.tasksLeft, MOST_TASKS, "opening it twice is the same visit");
  assert.deepEqual((await post("/task", { text: " Find a train " }, cookie)).body, { added: 1, later: [] });
  assert.deepEqual(started[0].calls, [{ path: "/api/tasks", body: { text: "Find a train", files: [], isSpoken: false } }]);
  for (const path of ["/api/settings", "/api/details", "/api/tasks", "/constructor"]) assert.equal((await post(path, {}, cookie)).status, 404, path);
  assert.equal((await get("/api/details", cookie)).status, 404);
  assert.equal((await post("/task", { text: "Hello" }, cookie, "text/plain")).status, 415);
  assert.equal((await post("/task", { text: "a".repeat(1001) }, cookie)).status, 400);
  assert.equal(started.length, 1);
});

test("a visit has a share of tasks, and a full house says when a place is free", async (t) => {
  const { post } = await setUp(t, { most: 1 });
  const { cookie, body: { endsAt } } = await post("/visit", {});
  for (let count = 0; count < MOST_TASKS; count += 1) assert.equal((await post("/task", { text: "One more" }, cookie)).status, 200);
  assert.equal((await post("/task", { text: "One more" }, cookie)).status, 429);
  const full = await post("/visit", {});
  assert.deepEqual([full.status, full.body.freeAt], [503, endsAt]);
});

test("a visit ends after its time, when asked, or when nobody is there", async (t) => {
  const { visits, started, post, get, pass } = await setUp(t, { most: 5 });
  const [ended, left, onPhone] = [await post("/visit", {}), await post("/visit", {}), await post("/visit", {}), await post("/visit", {})];
  assert.match((await post("/end", {}, ended.cookie)).rules, /Max-Age=0/);
  assert.equal(started[0].isStopped, true);
  assert.equal((await get("/events", ended.cookie)).status, 410);
  started[2].onPhone({ isConnected: true });
  started[3].onTasks([task()]);
  pass(LEFT_AFTER_MS + 1);
  await visits.sweep();
  assert.deepEqual(started.map(({ isStopped }) => isStopped), [true, true, false, false], "a phone keeps it going, and so does a job");
  pass(VISIT_MS);
  await visits.sweep();
  assert.equal(started[2].isStopped, true);
  assert.equal(visits.size(), 0);
  assert.equal((await post("/task", { text: "Hello" }, left.cookie)).status, 410);
  assert.equal((await post("/task", { text: "Hello" }, onPhone.cookie)).status, 410);
});

test("whoever looks away during a job still finds the answer", async (t) => {
  const { visits, started, post, get, pass } = await setUp(t);
  const [away, asking] = [await post("/visit", {}), await post("/visit", {})];
  for (const one of started) one.onTasks([task()]);
  pass(LEFT_AFTER_MS * 2);
  for (const one of started) one.onTasks([task({ status: "done" })]);
  pass(LEFT_AFTER_MS - 1);
  await visits.sweep();
  assert.equal(visits.size(), 2, "the clock starts when the job ends");
  assert.equal((await get("/state", asking.cookie)).status, 200);
  pass(2);
  await visits.sweep();
  assert.deepEqual(started.map(({ isStopped }) => isStopped), [true, false], "and again when someone looks");
  assert.ok(away.cookie);
});

test("one address can't take every place", async (t) => {
  const { post } = await setUp(t, { most: 9, newcomers: createLimit(2, 60_000) });
  assert.deepEqual([(await post("/visit", {})).status, (await post("/visit", {})).status, (await post("/visit", {})).status], [200, 200, 429]);
});

test("the page follows along live, until the visit is over", async (t) => {
  const { started, post, get } = await setUp(t);
  const { cookie } = await post("/visit", {});
  const events = readEvents((await get("/events", cookie)).body!);
  const next = async () => JSON.parse((await events.next()).value!.data);
  assert.deepEqual((await next()).jobs, []);
  started[0].onTasks([task()]);
  assert.equal((await next()).jobs[0].steps[0].text, "Opened erail.in");
  await post("/end", {}, cookie);
  assert.equal(await next(), null);
});

test("a finished job keeps its steps, and shows nothing the page doesn't need", () => {
  const before = jobOf(task());
  const over = jobOf({ ...task({ status: "done", steps: [], result: { isDone: true, summary: "Found", details: "", files: ["Trains.xlsx"], yourStep: { text: "Book it", kind: "book" } } }), bench: "private" } as Task, before);
  assert.equal(over.steps.length, 1);
  assert.deepEqual(over.result?.left, { text: "Book it", kind: "book" });
  assert.equal("bench" in over, false);
});

test("the link for the phone is read from what the agent says", () => {
  assert.deepEqual(readPhone("Telegram: to make @KiteBot yours, open https://t.me/KiteBot?start=ab_12-x and press Start.\n"), { link: "https://t.me/KiteBot?start=ab_12-x", isConnected: false });
  assert.equal(readPhone("Telegram: this chat is yours now. Nobody else can use the bot.")?.isConnected, true);
  assert.equal(readPhone("Kitefall is ready"), null);
});

test("without the link nobody starts a visit, and with it they stay let in", async (t) => {
  const { started, post, get } = await setUp(t, { key: "right-key-1" });
  const isOpen = async (cookie = "") => (await (await get("/state", cookie)).json() as any).isOpen;
  assert.equal(await isOpen(), false);
  assert.equal((await post("/visit", {})).status, 403);
  assert.equal((await post("/visit", {}, "kitefall_pass=wrong-key-1")).status, 403);
  const wrong = await post("/enter", { key: "wrong-key-1" });
  assert.deepEqual([wrong.status, wrong.cookie], [403, ""]);
  const { cookie, rules } = await post("/enter", { key: "right-key-1" });
  assert.match(rules, /HttpOnly; SameSite=Strict/);
  assert.equal(await isOpen(cookie), true);
  assert.equal((await post("/visit", {}, cookie)).status, 200);
  assert.equal(started.length, 1);
});

test("the waitlist takes an email, and nothing that isn't one", async (t) => {
  const { waiting, post } = await setUp(t, { key: "right-key-1", askers: createLimit(2, 60_000) });
  assert.equal((await post("/waitlist", { email: "asha at example" })).status, 400);
  assert.equal((await post("/waitlist", { email: "asha@example.com", wants: "x".repeat(301) })).status, 400);
  assert.equal((await post("/waitlist", { email: "asha@example.com" }, "", "text/plain")).status, 415);
  assert.equal((await post("/waitlist", { email: " asha@example.com", wants: " my bill " })).status, 400);
  assert.equal((await post("/waitlist", { email: "asha@example.com", wants: " my bill " })).status, 200);
  assert.deepEqual(waiting, [["asha@example.com", "my bill"]]);
  assert.equal((await post("/enter", { key: "wrong-key-1" })).status, 403);
  assert.equal((await post("/waitlist", { email: "ravi@example.com" })).status, 429, "and one address can't fill it");
});
