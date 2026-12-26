import assert from "node:assert/strict";
import { test } from "node:test";
import { gather } from "../src/stream.ts";

test("two pieces of one call in the same packet are both kept", async () => {
  const packet = (calls: object[]) => `data: ${JSON.stringify({ choices: [{ delta: { content: "", tool_calls: calls } }] })}\n`;
  const body = new Response([
    packet([{ index: 0, id: "a", function: { name: "save", arguments: "" } }, { index: 0, function: { arguments: '{"' } }]),
    packet([{ index: 0, function: { arguments: 'jobs": ' } }, { index: 0, function: { arguments: "[]}" } }, { index: 1, id: "b", function: { name: "other", arguments: "{}" } }]),
    "data: [DONE]\n",
  ].join("")).body;
  assert.ok(body);
  const { call } = await gather(body, () => {}, () => {});
  assert.deepEqual(call, { id: "a", function: { name: "save", arguments: '{"jobs": []}' } });
});
