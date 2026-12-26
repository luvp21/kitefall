import assert from "node:assert/strict";
import { test } from "node:test";
import { createRota } from "../src/rota.ts";

test("a model that failed rests for a minute, then gets its place back", () => {
  let now = 1000;
  const rota = createRota({ main: ["spare"] }, () => now);
  assert.equal(rota.pick("main"), "main");
  assert.equal(rota.hasOther("main", "main"), true);
  rota.failed("main");
  assert.equal(rota.pick("main"), "spare");
  now += 59_000;
  assert.equal(rota.pick("main"), "spare");
  now += 1000;
  assert.equal(rota.pick("main"), "main");
});

test("when all of them failed, they take turns", () => {
  let now = 1000;
  const rota = createRota({ main: ["spare"] }, () => now);
  rota.failed("main"); now += 10;
  rota.failed("spare"); now += 10;
  assert.equal(rota.hasOther("main", "spare"), false);
  assert.equal(rota.pick("main"), "main");
  rota.failed("main"); now += 10;
  assert.equal(rota.pick("main"), "spare");
  rota.answered("spare");
  assert.equal(rota.hasOther("main", "main"), true);
});

test("a model without a backup is simply asked again", () => {
  const rota = createRota({ main: ["spare"] });
  rota.failed("other");
  assert.equal(rota.pick("other"), "other");
  assert.equal(rota.hasOther("other", "other"), false);
});
