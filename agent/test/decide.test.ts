import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { meaningOf } from "../src/decide.ts";

const { fetch: realFetch } = globalThis;
const realKey = process.env.SARVAM_API_KEY;
afterEach(() => { globalThis.fetch = realFetch; if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey; });

function answers(body: unknown, status = 200) {
  process.env.SARVAM_API_KEY = "test";
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status });
}
const choice = (picked: string, sure: number) => ({ answers: { it: { choice: picked, probabilities: { [picked]: sure } } } });

test("a clear yes or no counts, and a doubtful one doesn't", async () => {
  answers(choice("yes", 0.97));
  assert.equal(await meaningOf("Send it", "haan bhej do"), "yes");
  answers(choice("no", 0.9));
  assert.equal(await meaningOf("Send it", "ruko"), "no");
  answers(choice("yes", 0.59));
  assert.equal(await meaningOf("Send it", "achha"), null);
});

test("a change or a question back is never taken as a yes", async () => {
  answers(choice("change", 0.99));
  assert.equal(await meaningOf("Send it", "haan but make it 6"), null);
  answers(choice("unclear", 0.99));
  assert.equal(await meaningOf("Send it", "who is Meena"), null);
});

test("no answer, a strange answer or no key all mean it wasn't understood", async () => {
  const { warn } = console;
  console.warn = () => {};
  answers({}, 500);
  assert.equal(await meaningOf("Send it", "ok go"), null);
  answers({ answers: {} });
  assert.equal(await meaningOf("Send it", "ok go"), null);
  delete process.env.SARVAM_API_KEY;
  assert.equal(await meaningOf("Send it", "ok go"), null);
  console.warn = warn;
});
