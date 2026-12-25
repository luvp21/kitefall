import assert from "node:assert/strict";
import { test } from "node:test";
import { isReadOut } from "../src/voice.ts";

test("notes that are read back word for word are noticed", () => {
  assert.ok(isReadOut("One job is done. The user still has to do this, about 20 minutes: print the form."));
  assert.ok(isReadOut("Your form is ready. ".repeat(20)));
  assert.ok(!isReadOut("Your library form is filled in. Just print it, sign it and hand it in by the fifth of January."));
  assert.ok(!isReadOut("Form भर गया। बस print करके sign कर दो।"));
});
