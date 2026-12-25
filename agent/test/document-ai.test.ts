import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { UNREAD, asRows, readScan } from "../src/document-ai.ts";

const realFetch = globalThis.fetch;
const realKey = process.env.SARVAM_API_KEY;
afterEach(() => { globalThis.fetch = realFetch; if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey; });

/** Stands in for Sarvam. Each path gives its answers one after the other, and the last one stays. */
function answer(replies: Record<string, { status?: number; body: unknown; headers?: Record<string, string> }[]>) {
  process.env.SARVAM_API_KEY = "test-key";
  const calls: { path: string; form: FormData | null }[] = [];
  globalThis.fetch = (async (url: string, { body }: RequestInit) => {
    const path = url.replace(/^.*\/job/, "");
    calls.push({ path, form: body instanceof FormData ? body : null });
    const list = replies[path];
    const { status = 200, body: said, headers } = list.length > 1 ? list.shift()! : list[0];
    return new Response(JSON.stringify(said), { status, headers });
  }) as typeof fetch;
  return calls;
}
const scan = { data: Buffer.from("jpg"), type: "image/jpeg" as const, script: "hi-IN", writing: "mixed" as const };
const never = new AbortController().signal;
const page = (number: number, ...texts: string[]) => ({ page_num: number, blocks: texts.map((text, index) => ({ text, reading_order: texts.length - index })) });

test("reads the pages in order, and never sends the file's own name", async () => {
  const calls = answer({
    "/parse": [{ status: 429, body: {}, headers: { "retry-after": "0.01" } }, { body: { job_id: "j1", status: "pending" } }],
    "/j1/status": [{ body: { status: "completed" } }],
    "/j1/results": [{ body: { documents: [{ source_file: { url: "https://secret" }, pages: [page(2), page(1, "second", "first")] }] } }],
  });
  assert.deepEqual(await readScan(scan, never), ["first\n\nsecond", UNREAD]);
  const form = calls[1].form!;
  assert.deepEqual([form.get("language"), form.get("content_type"), (form.get("file") as File).name], ["hi-IN", "mixed", "document.jpeg"]);
});

test("says plainly when the credits are used up, and doesn't try again", async () => {
  const calls = answer({ "/parse": [{ status: 402, body: {} }] });
  await assert.rejects(readScan(scan, never), /credits are used up/);
  assert.equal(calls.length, 1);
});

test("a document that failed is never passed off as an empty one", async () => {
  answer({ "/parse": [{ body: { job_id: "j2" } }], "/j2/status": [{ body: { status: "failed" } }] });
  await assert.rejects(readScan(scan, never), /could not read that document/);
});

test("turns a table into one line for each row", () => {
  assert.equal(asRows("<table><tr><th>Item</th><th>Price</th></tr><tr><td>Salt &amp; tea</td><td>₹ 40</td></tr></table>"), "Item | Price\nSalt & tea | ₹ 40");
  assert.equal(asRows(" 3 < 5 and <b> stays "), "3 < 5 and <b> stays");
});
