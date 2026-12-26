import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { useNewConnections } from "../src/connections.ts";

test("after a sleep no old connection is used again, and what is going on may end", async (t) => {
  let connections = 0;
  const server = createServer((request, response) => { setTimeout(() => response.end("ok"), request.url === "/slow" ? 100 : 0); }).on("connection", () => { connections += 1; });
  await new Promise<void>((done) => { server.listen(0, "127.0.0.1", done); });
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = async (path = "/") => { const text = await (await fetch(url + path)).text(); await new Promise((done) => setTimeout(done, 5)); return text; };
  await get(); await get();
  assert.equal(connections, 1, "usually one is used again");
  const slow = get("/slow");
  useNewConnections();
  await get();
  assert.equal(connections, 2);
  assert.equal(await slow, "ok");
});
