import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type BrowserContext, type Worker, chromium } from "playwright-core";

const CHROME = "/usr/bin/google-chrome";
/** Far less than the 20 seconds after which Kitefall no longer waits for a page. */
const SOON_MS = 6000;
let place: string;
let context: BrowserContext;
let worker: Worker;
/** A shop that has shown all it has, but never ends its page. */
const shop = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html" }).write(`<title>Shop</title><h1>Results</h1>${"<p>AA batteries, pack of 10</p>".repeat(60)}<button onclick="document.title = 'In the cart'">Add to cart</button>`);
});
const address = () => `http://127.0.0.1:${(shop.address() as AddressInfo).port}/`;

/** The extension's real files in a real Chrome. Only its first script is another one, so that it never asks the Kitefall on this laptop for orders. */
before(async () => {
  await new Promise<void>((done) => { shop.listen(0, "127.0.0.1", done); });
  place = await mkdtemp(join(tmpdir(), "kitefall-extension-"));
  const copy = join(place, "extension");
  await cp(new URL("../extension/", import.meta.url), copy, { recursive: true });
  const manifest = JSON.parse(await readFile(join(copy, "manifest.json"), "utf8"));
  await writeFile(join(copy, "manifest.json"), JSON.stringify({ ...manifest, host_permissions: ["<all_urls>"], optional_host_permissions: [] }));
  await writeFile(join(copy, "background.js"), `import { obey } from "./tab.js"; Object.assign(globalThis, { obey });`);
  context = await chromium.launchPersistentContext(join(place, "profile"), { executablePath: CHROME, headless: true, ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"] });
  const session = await context.browser()!.newBrowserCDPSession();
  const started = context.waitForEvent("serviceworker");
  await session.send("Extensions.loadUnpacked" as never, { path: copy } as never);
  worker = context.serviceWorkers()[0] ?? await started;
});
after(async () => { await context?.close(); shop.closeAllConnections(); shop.close(); await rm(place, { recursive: true, force: true }); });

type Obey = (order: { tabId: number; site: null; name: string; args: unknown[] }) => Promise<unknown>;
const obey = (tabId: number, name: string, ...args: unknown[]) => worker.evaluate((order) => (globalThis as unknown as { obey: Obey }).obey(order), { tabId, site: null, name, args });

test("a shop that never stops sending its page is read and used soon", { timeout: 30_000 }, async () => {
  const tabId = await worker.evaluate(async () => (await (globalThis as unknown as { chrome: { tabs: { create: (tab: object) => Promise<{ id: number }> } } }).chrome.tabs.create({ url: "about:blank" })).id);
  const from = Date.now();
  await obey(tabId, "open", address());
  const page = String(await obey(tabId, "read"));
  const number = Number(/\[(\d+)\] button Add to cart/.exec(page)?.[1]);
  assert.ok(number, page.slice(0, 300));
  await obey(tabId, "facts", number);
  assert.deepEqual(await obey(tabId, "press", number, "click"), { wasSent: true, failed: null });
  assert.match(String(await obey(tabId, "read")), /Title: In the cart/);
  const took = Date.now() - from;
  assert.ok(took < SOON_MS, `it took ${took} ms`);
});
