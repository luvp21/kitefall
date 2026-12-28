import assert from "node:assert/strict";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { KeyTrouble, refusal, tellKeyTrouble, watchKey } from "../src/key.ts";
import { WORK_MODEL, nextMove } from "../src/sarvam.ts";
import { createTasks, isOver } from "../src/tasks.ts";

const { fetch: realFetch } = globalThis;
const { SARVAM_API_KEY: realKey } = process.env;
afterEach(() => { globalThis.fetch = realFetch; if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey; });
const until = async (isTrue: () => boolean) => { for (let tries = 0; tries < 400 && !isTrue(); tries++) await new Promise((done) => setTimeout(done, 10)); assert.ok(isTrue()); };

test("a job that ends because the credits are used up says so, and what to do", async () => {
  process.env.SARVAM_API_KEY = "test";
  globalThis.fetch = async () => Response.json({ error: { message: "No credits available.", code: "insufficient_quota_error" } }, { status: 402 });
  const { error } = console;
  console.error = () => {};
  const tasks = createTasks(async () => { await nextMove(WORK_MODEL, [], []); return { isDone: true, summary: "", details: "", files: [] }; }, () => {});
  tasks.add([{ title: "Find a train", details: "" }]);
  await until(() => tasks.list().every(isOver));
  console.error = error;
  const [{ status, result }] = tasks.list();
  assert.equal(status, "failed");
  assert.match(result?.summary ?? "", /Sarvam credits are used up.*indus\.sarvam\.ai\/billing.*kitefall key/);
});

test("each kind of trouble with the key has its own words, and everything else has none", () => {
  assert.match(tellKeyTrouble(refusal(403, "x"), "English") ?? "", /didn’t accept the key/);
  assert.match(tellKeyTrouble(refusal(402, "x"), "Hinglish") ?? "", /credits khatam/);
  assert.doesNotMatch(tellKeyTrouble(refusal(402, "x"), "English", true) ?? "", /kitefall key|billing/, "a visitor can't add credits here");
  assert.equal(tellKeyTrouble(refusal(500, "x"), "English"), null);
  assert.equal(tellKeyTrouble("402", "English"), null);
  assert.ok(!(refusal(429, "x") instanceof KeyTrouble), "a busy minute passes by itself");
});

test("a new key in the .env file is used without starting again, and an empty one is not", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-key-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  t.mock.method(console, "log", () => {});
  const file = join(folder, ".env");
  const save = async (text: string) => { await writeFile(`${file}.new`, text); await rename(`${file}.new`, file); };
  process.env.SARVAM_API_KEY = "first";
  await save("SARVAM_API_KEY=first\n");
  watchKey(file, 20);
  const alive = setInterval(() => {}, 20);
  t.after(() => clearInterval(alive));
  await new Promise((done) => setTimeout(done, 60));
  await save("SARVAM_API_KEY=\nPORT=1\n");
  await new Promise((done) => setTimeout(done, 80));
  assert.equal(process.env.SARVAM_API_KEY, "first");
  await save("PORT=1\nSARVAM_API_KEY=\"second\"\n");
  await until(() => process.env.SARVAM_API_KEY === "second");
});
