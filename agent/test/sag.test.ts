import assert from "node:assert/strict";
import { test } from "node:test";
import { sagAt, sagInPixels, weightOf } from "../../studio/src/shared/sag.ts";

const at = (...places: number[]) => places.map((place) => ({ at: place, weight: 1 }));

test("a thread hangs lowest under the middle, and the same on both sides", () => {
  assert.deepEqual(sagAt(at(50)), [25]);
  const [left, middle, right] = sagAt(at(25, 50, 75));
  assert.ok(middle > left);
  assert.equal(left, right);
});

test("every cut lifts it, and with nothing left it is level", () => {
  const full = at(20, 50, 80);
  const cutOne = [full[0], { ...full[1], weight: 0 }, full[2]];
  const [before, after] = [sagInPixels(full, full, 64), sagInPixels(cutOne, full, 64)];
  assert.ok(after.every((depth, index) => depth < before[index]));
  assert.equal(after[1], after[0], "straight between the two that are left");
  assert.deepEqual(sagInPixels(full.map((load) => ({ ...load, weight: 0 })), full, 64), [0, 0, 0]);
});

test("it never hangs lower than there is room, and old things weigh more", () => {
  const many = at(10, 20, 30, 40, 50, 60, 70, 80, 90);
  assert.equal(Math.max(...sagInPixels(many, many, 64)), 64);
  assert.equal(weightOf(0), 1);
  assert.ok(weightOf(60) > weightOf(7));
  assert.ok(weightOf(10_000) <= 2);
});
