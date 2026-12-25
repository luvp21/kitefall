import assert from "node:assert/strict";
import { test } from "node:test";
import { type Order, createBridge, extensionId, handedTab } from "../src/handed-tab.ts";

const tab = { panel: "window-1", tabId: 7, site: "https://college.example" };

test("sends an order to the right panel and returns its answer", async () => {
  const seen: [string, Order][] = [];
  const bridge = createBridge((panel, order) => { seen.push([panel, order]); queueMicrotask(() => bridge.reply({ id: order.id, value: "the page" })); return true; });
  assert.equal(await bridge.controlTab(tab).read(), "the page");
  assert.deepEqual([seen[0][0], seen[0][1].tabId, seen[0][1].site, seen[0][1].name], ["window-1", 7, "https://college.example", "read"]);
  assert.equal(bridge.reply({ id: seen[0][1].id, value: "late" }), false);
});

test("never opens a website that wasn't handed over", async () => {
  let orders = 0;
  const page = createBridge(() => { orders += 1; return true; }).controlTab(tab);
  for (const url of ["https://bank.example/", "http://college.example/", "https://college.example.evil.example/"]) await assert.rejects(page.open(url), /Only https:\/\/college\.example/);
  assert.equal(orders, 0);
});

test("gives up when the panel is closed or silent", async () => {
  await assert.rejects(createBridge(() => false, { panelWaitMs: 0 }).controlTab(tab).read(), /panel is closed/);
  await assert.rejects(createBridge(() => true, { replyTimeoutMs: 20 }).controlTab(tab).read(), /did not answer/);
});

test("reports a held-back form as not sent, and problems as errors", async () => {
  const answerWith = (value: unknown) => { const bridge = createBridge((_, { id }) => { queueMicrotask(() => bridge.reply({ id, value })); return true; }); return bridge.controlTab(tab); };
  assert.equal(await answerWith({ wasSent: false }).press("click", 1, false), false);
  await assert.rejects(answerWith("That field is private").fill(1, "x"), /private/);
  await assert.rejects(answerWith(null).facts(3), /no element/);
});

test("accepts only whole websites, and knows its own extension", async () => {
  for (const site of ["file:///etc", "chrome://settings", "https://a.example/path", "javascript:alert(1)"]) assert.equal(handedTab.safeParse({ ...tab, site }).success, false, site);
  assert.match(await extensionId(), /^[a-p]{32}$/);
});

test("stops at once, even while waiting for a closed panel or a silent tab", async () => {
  for (const isOpen of [false, true]) {
    const stop = new AbortController();
    let orders = 0;
    const page = createBridge(() => { orders += 1; return isOpen; }).controlTab(tab, stop.signal);
    const startedAt = Date.now();
    const reading = assert.rejects(page.read(), { name: "AbortError" });
    stop.abort();
    await reading;
    assert.ok(Date.now() - startedAt < 200);
    const before = orders;
    await assert.rejects(page.press("click", 1, true), { name: "AbortError" });
    assert.equal(orders, before);
  }
});
