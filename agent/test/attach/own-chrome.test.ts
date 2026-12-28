import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chrome, openChrome } from "../../src/browser.ts";
import type { Surface } from "../../src/surface.ts";
import { CHROME } from "../../src/system.ts";
import { PDF, UPLOADS, missingLines, numberOf } from "./uploads-page.ts";

let server: Server, chrome: Chrome, profile: string, host: string;
before(async () => {
  server = createServer((_, response) => { response.writeHead(200, { "Content-Type": "text/html" }).end(UPLOADS); });
  await once(server.listen(0, "127.0.0.1"), "listening");
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  profile = await mkdtemp(join(tmpdir(), "kitefall-chrome-"));
  chrome = await openChrome({ chromePath: CHROME, profile, headless: true, allowedLocal: [host], screen: { width: 1920, height: 1080 }, readFile: async (url) => url, onClose: () => {} });
});
after(async () => { await chrome.close(); server.close(); await rm(profile, { recursive: true, force: true }); });
async function open(): Promise<{ surface: Surface; page: string }> {
  const { surface } = await chrome.openWindow(0);
  await surface.open(`http://${host}/`);
  return { surface, page: await surface.read() };
}

test("every upload box is there with what it is for and what it takes, also the hidden ones", async () => {
  const { surface, page } = await open();
  assert.deepEqual(missingLines(page), [], page);
  assert.doesNotMatch(page, /unseen/);
  const facts = await surface.facts(2);
  assert.deepEqual([facts.type, facts.label, facts.upload], ["file", "Photograph *", { takes: ".jpg,.jpeg", says: "JPG, 20 KB to 50 KB, 200 x 230 px", isMany: false }]);
});

test("a file goes into the box, the page notices, and the box names it", async () => {
  const { surface, page } = await open();
  assert.deepEqual(await surface.attach?.({ number: 2, name: "me.jpg", type: "image/jpeg", data: Buffer.alloc(30_000, 7).toString("base64"), isMore: false }), ["me.jpg"]);
  await surface.attach?.({ number: numberOf(page, "Signature"), name: "sign.jpg", type: "image/jpeg", data: "AAAA", isMore: false });
  const now = await surface.read();
  assert.match(now, /Photo is me\.jpg, 30000 bytes, image\/jpeg/);
  assert.match(now, /upload Photograph \* \(has: "me\.jpg"\)/);
  assert.match(now, /upload Signature \(has: "sign\.jpg"\)/);
});

test("a second file joins the first only where several are taken", async () => {
  const { surface, page } = await open();
  const number = numberOf(page, "Any letters");
  await surface.attach?.({ ...PDF, number, name: "one.pdf" });
  assert.deepEqual(await surface.attach?.({ ...PDF, number, name: "two.pdf", isMore: true }), ["one.pdf", "two.pdf"]);
  assert.deepEqual(await surface.attach?.({ ...PDF, number, name: "three.pdf" }), ["three.pdf"]);
  assert.deepEqual(await surface.attach?.({ ...PDF, number: numberOf(page, "Your work"), name: "work.pdf" }), []);
  assert.match(await surface.read(), /Took work\.pdf/);
});

test("a box that is only made at the press is caught and can be used", async () => {
  const { surface, page } = await open();
  assert.equal(await surface.press("click", numberOf(page, "Add a certificate"), false), true);
  const now = await surface.read();
  const number = numberOf(now, "Add a certificate \\(has");
  assert.ok(number, now);
  await surface.attach?.({ ...PDF, number, name: "course.pdf" });
  assert.match(await surface.read(), /Certificate is course\.pdf/);
});

test("no file goes into anything but an upload box", async () => {
  const { surface } = await open();
  await assert.rejects(async () => surface.attach?.({ ...PDF, number: 1, name: "x.pdf" }), /no upload box/);
});
