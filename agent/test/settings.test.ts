import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openSettings, settingsUpdate } from "../src/settings.ts";

test("changing one setting leaves the others alone", async () => {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-settings-"));
  try {
    const file = join(folder, "settings.json");
    const settings = await openSettings(file);
    await settings.set(settingsUpdate.parse({ weekGoal: 5, checkInAt: "" }));
    await settings.set(settingsUpdate.parse({ treat: " Biryani ", isRemembering: true, writing: "" }));
    await settings.set(settingsUpdate.parse({ isVoiceOn: false }));
    const saved = { isInMyChrome: false, isVoiceOn: false, checkInAt: "", weekGoal: 5, treat: "Biryani", isRemembering: true, writing: "" };
    assert.deepEqual(settings.get(), saved);
    assert.deepEqual((await openSettings(file)).get(), saved);
  } finally {
    await rm(folder, { recursive: true });
  }
});
