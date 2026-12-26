import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpeaker, isReadOut } from "../src/voice.ts";

test("notes that are read back word for word are noticed", () => {
  assert.ok(isReadOut("One job is done. The user still has to do this, about 20 minutes: print the form."));
  assert.ok(isReadOut("Your form is ready. ".repeat(20)));
  assert.ok(!isReadOut("Your library form is filled in. Just print it, sign it and hand it in by the fifth of January."));
  assert.ok(!isReadOut("Form भर गया। बस print करके sign कर दो।"));
});

test("two results never run into each other", async () => {
  const heard: [string, number][] = [];
  const speaker = createSpeaker({ pauseMs: 60, play: async (wav) => { heard.push([`${wav} begins`, Date.now()]); await new Promise((done) => setTimeout(done, 20)); heard.push([`${wav} ends`, Date.now()]); } });
  await Promise.all([speaker.play(Buffer.from("one"), () => true), speaker.play(Buffer.from("muted"), () => false), speaker.play(Buffer.from("two"), () => true)]);
  assert.deepEqual(heard.map(([what]) => what), ["one begins", "one ends", "two begins", "two ends"]);
  assert.ok(heard[2][1] - heard[1][1] >= 55, "there is a breath in between");
});
