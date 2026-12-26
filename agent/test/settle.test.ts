import assert from "node:assert/strict";
import { test } from "node:test";
import { hasMovedOn } from "../src/settle.ts";
import type { Task } from "../src/tasks.ts";

const job = (id: string, asks: string | null) => ({ id, question: asks ? { kind: "approve", text: asks } : null }) as unknown as Task;

test("a yes that was given is not asked for out loud", () => {
  const news = [job("a", null), job("b", "Submit the form")];
  assert.equal(hasMovedOn(news, news), false);
  assert.equal(hasMovedOn(news, [job("a", null), job("b", null)]), true);
  assert.equal(hasMovedOn(news, [job("a", null), job("b", "Type the other 16 rows")]), true);
  assert.equal(hasMovedOn([job("a", null)], [job("a", null), job("b", null)]), false);
});
