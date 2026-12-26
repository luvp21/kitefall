import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openCentral } from "../src/central.ts";

test("it knows when the laptop was opened, also before its next look", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "central-"));
  const server = createServer((_, response) => { response.setHeader("Content-Type", "application/json"); response.end(JSON.stringify({ key: "k" })); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  let clock = 1_000_000;
  const { port } = server.address() as { port: number };
  const central = openCentral(`http://127.0.0.1:${port}`, join(folder, "server.json"), { now: () => clock, looksEveryMs: 60_000 });
  t.after(async () => { central.stop(); server.close(); server.closeAllConnections(); await rm(folder, { recursive: true, force: true }); });

  clock += 60_000;
  assert.equal(central.awakeSince(), 1_000_000, "nothing looks yet, so this was no sleep");
  central.start();
  const held = central.renewed();
  clock += 5000;
  assert.equal(central.awakeSince(), 1_000_000);
  assert.equal(held.aborted, false);
  clock += 15_000;
  assert.equal(central.awakeSince(), clock, "the clock jumped, so the lid was closed");
  assert.equal(held.aborted, true, "the old question is asked again on a new connection");
  const opened = clock;
  clock += 5000;
  assert.equal(central.awakeSince(), opened);
});
