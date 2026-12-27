import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { answersAll, commandDeservesMore, deservesMore, isAboutPhoto, isSomethingElse, meaningOf, onlyLooks } from "../src/decide.ts";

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

test("a message leaves a question open only if that is clear", async () => {
  answers(choice("other", 0.95));
  assert.equal(await isSomethingElse("Which city?", "find me shoes under 2000"), true);
  answers(choice("other", 0.6));
  assert.equal(await isSomethingElse("Which city?", "the usual"), false);
  answers(choice("answer", 0.99));
  assert.equal(await isSomethingElse("Which city?", "Surat"), false);
});

const likely = (probabilities: Record<string, number>) => ({ answers: { it: { choice: Object.keys(probabilities)[0], probabilities } } });

test("a button counts as a mere look, and an answer as whole, only when that is nearly sure", async () => {
  const button = { button: "Proceed", about: "Challan status", asks: ["Vehicle number (text)"] };
  answers(likely({ looks: 0.7, acts: 0.2, unclear: 0.1 }));
  assert.equal(await onlyLooks(button), true);
  answers(likely({ looks: 0.6, acts: 0.1, unclear: 0.3 }));
  assert.equal(await onlyLooks(button), false);
  answers(likely({ whole: 0.95, part: 0.05 }));
  assert.equal(await answersAll("is it paid", "Yes, on 19 December."), true);
  assert.equal(await answersAll("x".repeat(700), "Yes"), false, "a long request has too many parts");
  answers(likely({ whole: 0.85, part: 0.15 }));
  assert.equal(await answersAll("is it paid", "Yes"), false);
});

test("words go with a photo that waits unless they are surely about something else", async () => {
  answers(likely({ own: 0.9, photo: 0.1 }));
  assert.equal(await isAboutPhoto("find a train", "Property tax bill"), false);
  answers(likely({ own: 0.6, photo: 0.4 }));
  assert.equal(await isAboutPhoto("bijli bill", "Electricity bill"), true);
});

test("without an answer from the model the user is asked, the work is checked, and the photo is kept with its words", async () => {
  const { warn } = console;
  console.warn = () => {};
  answers({}, 429);
  assert.deepEqual([await onlyLooks({ button: "OK", about: "City", asks: ["City (text)"] }), await answersAll("a", "b"), await isAboutPhoto("a", "")], [false, false, true]);
  console.warn = warn;
});

test("more time needs a clear yes, and an end needs a clear no", async () => {
  const { warn } = console;
  console.warn = () => {};
  for (const ask of [deservesMore, commandDeservesMore]) {
    answers(choice("more", 0.9));
    assert.equal(await ask({}), "more");
    answers(choice("stop", 0.75));
    assert.equal(await ask({}), "stop");
    for (const doubtful of [choice("more", 0.5), choice("stop", 0.42), choice("unclear", 0.99), {}]) { answers(doubtful); assert.equal(await ask({}), "unsure"); }
  }
  console.warn = warn;
});
