import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { PDF, UPLOADS, missingLines, numberOf } from "./attach/uploads-page.ts";
import { type BrowserContext, type Worker, chromium } from "playwright-core";
import { CHROME } from "../src/system.ts";

/** Far less than the 20 seconds after which Kitefall no longer waits for a page. */
const SOON_MS = 6000;
let place: string;
let context: BrowserContext;
let worker: Worker;
const NEXT_PAGE_MS = 3000;
const GOODS = `<title>Shop</title><h1>Results</h1>${"<p>AA batteries, pack of 10</p>".repeat(60)}<button onclick="document.title = 'In the cart'">Add to cart</button>`;
/** Its last picture never comes, so Chrome always says that the page is still loading. */
const UNFINISHED = `<img src="/never">`;
const pages: Record<string, string> = {
  "/uploads": UPLOADS,
  "/ages": `<title>Passenger</title><label>Age <input name="age"></label>`,
  "/goodbye": `${GOODS}${UNFINISHED}<script>setTimeout(() => { location.href = "someapp://open"; }, 1500)</script>`,
  "/form": `${GOODS}${UNFINISHED}<form action="/next"><button>Show the cart</button></form>`,
};
/** A shop that has shown all it has, but never ends its page. */
const shop = createServer(({ url = "/" }, response) => {
  if (url === "/never") return;
  const html = { "Content-Type": "text/html" };
  if (url.startsWith("/next")) { setTimeout(() => response.writeHead(200, html).end("<title>Cart</title><h1>One thing in the cart</h1>"), NEXT_PAGE_MS); return; }
  if (pages[url]) { response.writeHead(200, html).end(pages[url]); return; }
  response.writeHead(200, html).write(GOODS);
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

const openTab = () => worker.evaluate(async () => (await (globalThis as unknown as { chrome: { tabs: { create: (tab: object) => Promise<{ id: number }> } } }).chrome.tabs.create({ url: "about:blank" })).id);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("a shop that never stops sending its page is read and used soon", { timeout: 30_000 }, async () => {
  const tabId = await openTab();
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

test("a page that says goodbye to open an app, but stays, is used soon", { timeout: 30_000 }, async () => {
  const tabId = await openTab();
  await obey(tabId, "open", `${address()}goodbye`);
  await pause(1500);
  const from = Date.now();
  assert.match(String(await obey(tabId, "read")), /button Add to cart/);
  const took = Date.now() - from;
  assert.ok(took < NEXT_PAGE_MS, `it took ${took} ms`);
});

test("a page that is really left is waited for until the next one is there", { timeout: 30_000 }, async () => {
  const tabId = await openTab();
  await obey(tabId, "open", `${address()}form`);
  const number = Number(/\[(\d+)\] button Show the cart/.exec(String(await obey(tabId, "read")))?.[1]);
  await obey(tabId, "facts", number);
  await obey(tabId, "press", number, "click", true);
  assert.match(String(await obey(tabId, "read")), /One thing in the cart/);
});

test("a question is answered on the page itself, and the page can't look into the field", { timeout: 30_000 }, async () => {
  const tabId = await openTab();
  await obey(tabId, "open", `${address()}ages`);
  await obey(tabId, "read");
  const asked = { number: 1, words: { other: "How old is papa?" }, done: "Send", hint: "Type your answer" };
  assert.equal(await obey(tabId, "ask", asked), null);
  const page = context.pages().find((one) => one.url().endsWith("/ages"))!;
  await page.bringToFront();
  await page.keyboard.type("58");
  assert.equal(await page.evaluate(() => (globalThis as { kitefallCircle?: unknown }).kitefallCircle), undefined, "the page knows nothing of it");
  await page.keyboard.press("Enter");
  assert.equal(await obey(tabId, "ask", asked), "58");
  await obey(tabId, "circle", null);
  assert.equal(await page.locator("kitefall-circle").count(), 0);
});

test("the user's own files go into upload boxes there too, also into one that is only made at the press", { timeout: 30_000 }, async () => {
  const tabId = await openTab();
  await obey(tabId, "open", `${address()}uploads`);
  const page = String(await obey(tabId, "read"));
  assert.deepEqual(missingLines(page), [], page);
  assert.deepEqual(await obey(tabId, "attach", { number: 2, name: "me.jpg", type: "image/jpeg", data: Buffer.alloc(3_000_000, 7).toString("base64"), isMore: false }), { failed: null, holds: ["me.jpg"] });
  const number = numberOf(page, "Add a certificate");
  await obey(tabId, "facts", number);
  await obey(tabId, "press", number, "click", false);
  const now = String(await obey(tabId, "read"));
  assert.match(now, /Photo is me\.jpg, 3000000 bytes, image\/jpeg/);
  await obey(tabId, "attach", { ...PDF, number: numberOf(now, "Add a certificate \\(has"), name: "course.pdf" });
  assert.match(String(await obey(tabId, "read")), /Certificate is course\.pdf/);
});
