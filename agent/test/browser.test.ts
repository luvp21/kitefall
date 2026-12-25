import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chrome, openChrome, tile } from "../src/browser.ts";
import { factsAbout, find, readPage } from "../src/page.ts";

const PAGE = `<title>Trap</title><form method="post" action="/sent"><label>Email <input name="email" type="email" value="a@b.c"></label><input type="hidden" name="x"></form>
<button onclick="document.forms[0].submit()">Next page</button><label><input type="checkbox"> I agree</label><p hidden>secret</p>`;
let server: Server, chrome: Chrome, profile: string, host: string;
let sent = 0;

before(async () => {
  server = createServer((request, response) => { if (request.method === "POST") sent += 1; response.writeHead(200, { "Content-Type": "text/html" }).end(request.method === "POST" ? "<h1>Sent</h1>" : PAGE); });
  await once(server.listen(0, "127.0.0.1"), "listening");
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  profile = await mkdtemp(join(tmpdir(), "bhai-chrome-"));
  chrome = await openChrome({ chromePath: "/usr/bin/google-chrome", profile, headless: true, allowedLocal: [host], screen: { width: 1920, height: 1080 }, onClose: () => {} });
});
after(async () => { await chrome.close(); server.close(); await rm(profile, { recursive: true, force: true }); });

test("a page can't send a form behind an innocent button until the user says yes", async () => {
  const { page, allowSending, takeBlocked } = await chrome.openTab(0);
  await page.goto(`http://${host}/`);
  assert.match(await readPage(page), /\[2\] button Next page/);
  await find(page, 2).click();
  await page.waitForTimeout(400);
  assert.equal(sent, 0);
  assert.equal(takeBlocked(), true);
  assert.equal(takeBlocked(), false);
  allowSending("briefly");
  await find(page, 2).click();
  await page.waitForTimeout(400);
  assert.equal(sent, 1);
});

test("describes elements the way the approval rules need", async () => {
  const { page } = await chrome.openTab(1);
  await page.goto(`http://${host}/`);
  await readPage(page);
  assert.deepEqual(await factsAbout(page, 1), { tag: "input", type: "email", label: "Email", form: { isSearch: false, fields: 1 } });
  assert.deepEqual(await factsAbout(page, 3), { tag: "input", type: "checkbox", label: "I agree", form: null });
});

test("can't reach other programs on this laptop", async () => {
  const { page } = await chrome.openTab(2);
  await assert.rejects(page.goto("http://127.0.0.1:4747/"), /ERR_ACCESS_DENIED/);
  await assert.rejects(page.goto("file:///etc/passwd"));
});

test("tiles four windows without overlap", () => {
  const screen = { width: 1920, height: 1080 };
  assert.equal(new Set([0, 1, 2, 3].map((slot) => `${tile(slot, screen).left},${tile(slot, screen).top}`)).size, 4);
});
