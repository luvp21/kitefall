import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { TALK_MODEL, WORK_MODEL, nextMove, pauseAfter, untangle } from "../src/sarvam.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("a full minute is waited out, while other trouble ends sooner", () => {
  assert.deepEqual([1, 2, 3, 4].map((failed) => pauseAfter(failed, false, 0.5)), [2000, 4000, 8000, null]);
  const pauses = Array.from({ length: 10 }, (_, index) => pauseAfter(index + 1, true, 0.5));
  assert.equal(pauses.at(-1), null);
  assert.ok(pauses.reduce<number>((sum, pause) => sum + (pause ?? 0), 0) > 60_000);
  assert.notEqual(pauseAfter(3, true, 0), pauseAfter(3, true, 1), "jobs don't all come back at once");
});

test("a job goes on after Sarvam was too busy once, and a wrong request is not repeated", async () => {
  process.env.SARVAM_API_KEY ??= "test";
  let asked = 0;
  globalThis.fetch = async () => (++asked === 1 ? new Response("Rate limit exceeded", { status: 429 }) : Response.json({ choices: [{ message: { content: "Ready" } }] }));
  assert.equal((await nextMove("model", [], [])).text, "Ready");
  asked = 0;
  globalThis.fetch = async () => { asked++; return new Response("Bad request", { status: 400 }); };
  await assert.rejects(nextMove("model", [], []), /returned 400/);
  assert.equal(asked, 1);
});

test("an answer that was written inside another one goes back to its own place", () => {
  const leaked = { is_done: true, summary: 'I drew a tiger.</summary>\n<｜DSML｜ parameter name="details" string="true">It is orange.</details>', files: ["tiger.png"] };
  assert.deepEqual(untangle(leaked), { is_done: true, summary: "I drew a tiger.", details: "It is orange.", files: ["tiger.png"] });
  assert.equal(untangle({ ...leaked, details: "Mine" }).details, "Mine");
  const page = { content: "<p>Hello</p>\n<b>you</b>", count: 0, empty: "" };
  assert.deepEqual(untangle(page), page);
});

/** Each model answers with its own name, unless it is down. Returns which ones were asked. */
function models(down: Record<string, number>) {
  const asked: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const { model } = JSON.parse(String(options?.body));
    asked.push(model);
    return down[model] ? new Response("Trouble", { status: down[model] }) : Response.json({ choices: [{ message: { content: model } }] });
  };
  return asked;
}

test("the backup answers at once when the work model is down, and stays for the next question", async () => {
  const { warn } = console;
  console.warn = () => {};
  const talk = models({ [TALK_MODEL]: 404, [WORK_MODEL]: 0 });
  assert.equal((await nextMove(TALK_MODEL, [], [])).text, WORK_MODEL, "a model that is gone has a backup too");
  assert.deepEqual(talk, [TALK_MODEL, WORK_MODEL]);
  const asked = models({ [WORK_MODEL]: 503 });
  const startedAt = Date.now();
  const { text } = await nextMove(WORK_MODEL, [], []);
  assert.notEqual(text, WORK_MODEL);
  assert.ok(Date.now() - startedAt < 500, "nobody waits when somebody else can answer");
  assert.equal((await nextMove(WORK_MODEL, [], [])).text, text);
  assert.deepEqual(asked, [WORK_MODEL, text, text], "the one that failed isn't asked again right away");
  console.warn = warn;
});

test("a wrong key or an empty balance is not tried on the backup", async () => {
  for (const status of [400, 401, 402, 403]) {
    const asked = models({ "some-model": status });
    await assert.rejects(nextMove("some-model", [], []), new RegExp(`returned ${status}`));
    assert.equal(asked.length, 1);
  }
});

test("stopping a job ends the wait at once", async () => {
  globalThis.fetch = () => new Promise(() => {});
  const stop = new AbortController();
  const answer = nextMove("some-model", [], [], stop.signal);
  stop.abort(new Error("Stopped by the user"));
  await assert.rejects(answer, /Stopped by the user/);
});

test("a model that thinks in circles is cut off, and its backup answers", async () => {
  const { warn } = console;
  console.warn = () => {};
  const asked: string[] = [];
  let sent = 0;
  const line = (delta: object) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
  globalThis.fetch = async (_url, init) => {
    const { model } = JSON.parse(String(init?.body));
    asked.push(model);
    const decides = [line({ reasoning_content: "Hm. ".repeat(1000) }), line({ tool_calls: [{ index: 0, id: "1", function: { name: "finish", arguments: "{}" } }] }), new TextEncoder().encode("data: [DONE]\n\n")];
    return new Response(asked.length === 1
      ? new ReadableStream({ pull(out) { sent += 1; out.enqueue(line({ reasoning_content: "Wait, let me think again. ".repeat(40) })); } })
      : new ReadableStream({ start(out) { decides.forEach((part) => out.enqueue(part)); out.close(); } }));
  };
  const { move } = await nextMove("deepseekv4.1-flash-1017", [], [], undefined, undefined, () => {}).catch(() => ({ move: null }));
  assert.equal(move?.name, "finish");
  assert.equal(asked.length, 2);
  assert.ok(sent < 40, "it isn't listened to for minutes");
  console.warn = warn;
});
