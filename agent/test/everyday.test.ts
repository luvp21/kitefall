import assert from "node:assert/strict";
import { test } from "node:test";
import { createCaller } from "../src/call-user.ts";
import { type Circled, type Mark, markFor } from "../src/circle.ts";
import { createEveryday } from "../src/everyday.ts";
import { type Order, createBridge } from "../src/handed-tab.ts";
import { stayWith, tellCheck } from "../src/person-check.ts";
import type { RobotCheck } from "../src/surface.ts";
import type { Task } from "../src/tasks.ts";
import { createTravel, ownerOf } from "../src/travel.ts";

const never = new AbortController().signal;
const mark = markFor({ number: null, what: "Sign in", language: "English" });
/** The extension's side: asks for orders and answers each one. */
function connect(answer: (order: Order) => unknown) {
  const seen: Order[] = [];
  const bridge = createBridge((_, order) => everyday.tell(order), { panelWaitMs: 0, replyTimeoutMs: 500 });
  const everyday = createEveryday({ bridge: () => bridge, launch: async () => {}, holdMs: 20, gapMs: 200, patienceMs: 0, opensWithinMs: 0 });
  let isOn = true;
  const ask = async () => { while (isOn) for (const order of await everyday.poll()) { seen.push(order); bridge.reply({ id: order.id, value: answer(order) }); } };
  return { everyday, seen, start: () => void ask(), stop: () => { isOn = false; } };
}

test("a job gets a tab of its own in the user's Chrome, and orders only reach that one", async () => {
  const { everyday, seen, start, stop } = connect(({ name }) => ({ new: 42, read: "URL: https://a.example/", picture: `data:image/jpeg;base64,${Buffer.from("jpg").toString("base64")}` })[name] ?? null);
  start();
  const { surface, picture } = await everyday.openTab(true);
  assert.equal(surface.isTheirs, true);
  await surface.open("https://a.example/");
  assert.match(await surface.read(), /a\.example/);
  assert.equal(String(await picture()), "jpg");
  assert.equal(await picture(), null, "Chrome allows only a few pictures");
  assert.equal(String(await picture(true)), "jpg", "one that somebody waits for is always taken");
  await surface.release(true);
  assert.deepEqual(seen[0].args, [true], "the user is busy, so it stays behind");
  assert.deepEqual(seen.map(({ name, tabId, site }) => [name, tabId, site]), [["new", 0, null], ["open", 42, null], ["read", 42, null], ["picture", 42, null], ["picture", 42, null], ["close", 42, null]]);
  await surface.list?.typeIn("https://a.example").state().catch(() => {});
  assert.equal(seen.at(-1)?.site, "https://a.example", "rows stay on the website they were shown on");
  stop();
});

test("the board comes to the front in the user's Chrome, if that Chrome is there", async () => {
  const { everyday, seen, start, stop } = connect(() => null);
  assert.equal(await everyday.showBoard(), false, "nobody asks for orders");
  start();
  assert.equal(await everyday.showBoard(), true);
  assert.deepEqual(seen.map(({ name }) => name), ["board"]);
  everyday.met(false);
  assert.equal(await everyday.showBoard(), false, "an older extension doesn't know this order");
  stop();
});

test("Chrome that is closed is started, and one that never answers is given up on", async () => {
  let started = 0;
  const everyday = createEveryday({ bridge: () => createBridge(() => false), launch: async () => { started += 1; if (started === 2) void everyday.poll(); }, holdMs: 20, gapMs: 50, patienceMs: 0, opensWithinMs: 0 });
  assert.equal(await everyday.reach(), false);
  assert.equal(await everyday.reach(), true);
  everyday.leave();
  assert.equal(everyday.isHere(), false);
  assert.equal(everyday.tell({ id: "1", tabId: 1, site: null, name: "read", args: [] }), false);
});

test("orders wait for the next question if the extension is gone when they come", async () => {
  const everyday = createEveryday({ bridge: () => createBridge(() => false), launch: async () => {}, holdMs: 200 });
  await everyday.poll(AbortSignal.timeout(5));
  void everyday.poll().then(() => {});
  const gone = new AbortController();
  const lost = everyday.poll(gone.signal);
  gone.abort();
  assert.deepEqual(await lost, []);
});

test("an address belongs to whoever owns its name", () => {
  const owners = { "https://www.amazon.in/x": "amazon.in", "https://pay.shop.co.in/": "shop.co.in", "https://connect.torrentpower.com/": "torrentpower.com", "https://uidai.gov.in/": "uidai.gov.in", "http://127.0.0.1:80/": "127.0.0.1" };
  for (const [url, owner] of Object.entries(owners)) assert.equal(ownerOf(url), owner);
});

test("a job stays on the website it began on, or on those the user named, unless they say yes", async () => {
  const asked: string[] = [];
  const travel = createTravel({ said: "Compare it on Amazon and flip-kart", allowedLocal: [], ask: async (what) => { asked.push(what); return what.includes("billdesk"); } });
  assert.equal(await travel.mayBeOn("https://www.amazon.in/"), true);
  assert.equal(await travel.mayBeOn("https://www.flipkart.com/"), true);
  assert.equal(await travel.mayBeOn("https://pay.billdesk.com/"), true);
  assert.equal(await travel.mayBeOn("https://billdesk.com/again"), true);
  assert.equal(await travel.mayBeOn("https://evil.example/?data=1"), false);
  assert.equal(await travel.mayBeOn("https://evil.example/2"), false);
  assert.equal(await travel.mayBeOn("http://192.168.1.1/"), false, "the user's own network is never touched");
  assert.deepEqual(asked, ["Go on to billdesk.com in your own Chrome", "Go on to evil.example in your own Chrome"], "each one once");
});

test("a CAPTCHA is left to the user, and the job goes on as soon as it is passed", async () => {
  const page = (looks: (RobotCheck | null)[], circles: Circled[] = []) => ({ robotCheck: async () => looks.shift() ?? null, circle: async () => circles.shift() ?? "clear" as const });
  /** What should be passed gets long enough for a busy computer, and ends as soon as it is. */
  const within = async (surface: Parameters<typeof stayWith>[0], ms = 80, isSignIn = false) => {
    const { passed, leave } = stayWith(surface, mark, 2, isSignIn);
    let timer: NodeJS.Timeout | undefined;
    const said = await Promise.race([passed, new Promise((done) => { timer = setTimeout(done, ms, "still waiting"); })]);
    clearTimeout(timer);
    await leave();
    return said;
  };
  const looks: (RobotCheck | null)[] = ["box", "box", null, "box", null, null, null, null, null];
  assert.equal(await within(page(looks), 3000), "yes");
  assert.equal(looks.length, 0, "one look without it is not enough");
  assert.equal(await within(page([])), "still waiting", "a sign-in ends when the user says so");
  assert.equal(await within(page(["box"], Array(200).fill("open"))), "still waiting", "a password is still missing on the same page");
  assert.equal(await within(page([], ["open", "open"]), 3000, true), "yes", "they are signed in once the place for the password is gone");
  assert.equal(await within(page([]), 80, true), "still waiting", "nothing was there to sign in to yet");
  assert.equal(await within(page([], ["open", "open", "done"]), 3000), "yes", "they said so on the page itself");
  assert.equal(await within({ robotCheck: async () => null, circle: async () => { throw new Error("Unknown order"); } }), "still waiting", "an extension that can't draw it yet stops nothing");
  assert.equal(tellCheck(null), "");
  assert.match(tellCheck("letters"), /Fill in everything else first.*hand_over/s);
});

test("the circle is gone once the question is, even if it was just being drawn", async () => {
  const drawn: (string | null)[] = [];
  const slow = { robotCheck: async () => null, circle: async (given: Mark | null) => { if (given) await new Promise((done) => setTimeout(done, 20)); drawn.push(given && "circle"); return "open" as const; } };
  const { leave } = stayWith(slow, mark, 2);
  await new Promise((done) => setTimeout(done, 12));
  await leave();
  await new Promise((done) => setTimeout(done, 40));
  assert.equal(drawn.at(-1), null);
});

test("the user is called once for each check, and the call goes away with it", async () => {
  const calls: { body: string; signal: AbortSignal; pick: (name: string) => void }[] = [];
  const answers: string[] = [];
  const call = createCaller({ popUp: (_, body, __, signal) => new Promise((done) => { calls.push({ body, signal, pick: done }); }), answer: (id, answer) => { answers.push(`${id} ${answer}`); return true; } });
  const task = (id: string, kind: string | null) => ({ id, title: "Pay the bill", note: { language: "English" }, question: kind && { kind, text: "Pass the check" } }) as unknown as Task;
  const [one, two] = [task("1", "takeover"), task("2", "takeover")];
  call([one, task("3", "approve")]);
  call([one, two]);
  assert.deepEqual(calls.map(({ body }) => body), ["Pay the bill: Pass the check", "Pay the bill: Pass the check"]);
  call([two]);
  assert.deepEqual(calls.map(({ signal }) => signal.aborted), [true, false]);
  calls[1].pick("yes");
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(answers, ["2 yes"]);
});

test("pages for the user are opened in their Chrome, for the job that found them", async () => {
  const { everyday, seen, start, stop } = connect(({ name }) => (name === "new" ? 43 : null));
  start();
  const { tabId } = await everyday.openTab(false, never);
  await everyday.openPages(["https://a.example/", "https://b.example/"], tabId);
  await everyday.openPages(["https://c.example/"], null);
  stop();
  assert.deepEqual(seen.slice(1).map(({ name, tabId: where, args }) => [name, where, args]), [["pages", 43, [["https://a.example/", "https://b.example/"]]], ["pages", 0, [["https://c.example/"]]]]);
});

test("a website that was passed over with a change is asked about again", async () => {
  let times = 0;
  const travel = createTravel({ said: "Compare it on Amazon", allowedLocal: [], ask: async () => { times += 1; return times === 1 ? null : true; } });
  assert.equal(await travel.mayBeOn("https://www.amazon.in/"), true);
  assert.equal(await travel.mayBeOn("https://www.flipkart.com/"), false);
  assert.equal(await travel.mayBeOn("https://www.flipkart.com/"), true);
});

test("a job goes on in the tab of the one before it, or gets a new one if that was closed", async () => {
  const names: string[] = [];
  const bridge = createBridge((_, order) => everyday.tell(order), { panelWaitMs: 0, replyTimeoutMs: 500 });
  const everyday = createEveryday({ bridge: () => bridge, launch: async () => {}, holdMs: 20, gapMs: 200, patienceMs: 0, opensWithinMs: 0 });
  const open = [42];
  let isOn = true;
  void (async () => {
    while (isOn) for (const { id, name, tabId } of await everyday.poll()) {
      names.push(name);
      bridge.reply(name === "new" ? { id, value: 43 } : open.includes(tabId) ? { id, value: "URL: https://a.example/paid" } : { id, problem: "That tab was closed" });
    }
  })();
  assert.equal((await everyday.openTab(false, undefined, 42)).tabId, 42);
  assert.deepEqual(names, ["read"], "nothing was opened");
  assert.equal((await everyday.openTab(false, undefined, 7)).tabId, 43);
  isOn = false;
});
