import assert from "node:assert/strict";
import { test } from "node:test";

type Tab = { id: number; url: string; active: boolean };
/** A small stand-in for Chrome, to run the extension's real background script. */
function fakeChrome(tabs: Tab[]) {
  const on: Record<string, (...given: never[]) => unknown> = {};
  const kept: Record<string, unknown> = {};
  const event = (name: string) => ({ addListener: (run: (...given: never[]) => unknown) => { on[name] ??= run; } });
  const chrome = {
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} }, commands: { onCommand: event("command") },
    storage: { session: { get: async (key: string) => (key in kept ? { [key]: kept[key] } : {}), set: async (more: object) => { Object.assign(kept, more); }, remove: async (key: string) => { delete kept[key]; } } },
    tabs: { query: async () => tabs, get: async (id: number) => tabs.find((tab) => tab.id === id), onUpdated: event("updated"), onActivated: event("activated"), onRemoved: event("removed"), onCreated: event("created") },
    runtime: { onInstalled: event("installed"), onStartup: event("startup"), onMessage: event("message") },
    permissions: { contains: async () => false, onAdded: event("allowed"), onRemoved: event("forbidden") }, alarms: { create: async () => {}, onAlarm: event("alarm") },
  };
  const go = (id: number, url: string) => (on.updated as (...given: unknown[]) => Promise<void>)(id, { url }, { active: tabs.find((tab) => tab.id === id)?.active });
  return { chrome, kept, go, show: (id: number) => (on.activated as (...given: unknown[]) => Promise<void>)({ tabId: id }), install: () => (on.installed as () => void)() };
}

const tabs: Tab[] = [{ id: 1, url: "https://example.com/", active: true }, { id: 2, url: "https://m.youtube.com/watch?v=secret", active: false }];
const { chrome, kept, go, show, install } = fakeChrome(tabs);
const sent: { path: string; body: string }[] = [];
let isOff = false;
Object.assign(globalThis, {
  chrome, fetch: async (address: string, { body }: { body: string }) => {
    if (isOff) throw new Error("not running");
    sent.push({ path: new URL(address).pathname, body });
    return { ok: true, json: async () => (address.endsWith("/api/sites") ? [{ id: "plan", site: "youtube.com" }] : { ok: true }) };
  },
});
await import(new URL("../extension/background.js", import.meta.url).href);
const opened = () => sent.splice(0).filter(({ path }) => path === "/api/opened").map(({ body }) => JSON.parse(body));

test("says which plan came up, once per visit, and never what was opened", async () => {
  await go(1, "https://www.youtube.com/watch?v=private");
  assert.ok(sent.every(({ body }) => !/youtube|private/.test(body)), "no address leaves Chrome");
  assert.deepEqual(opened(), [{ id: "plan" }]);
  await go(1, "https://www.youtube.com/watch?v=next");
  assert.deepEqual(opened(), [], "the next video is the same visit");
  await go(1, "https://example.com/");
  await go(1, "https://notyoutube.com/");
  assert.deepEqual(opened(), []);
  await go(1, "https://youtube.com/");
  assert.deepEqual(opened(), [{ id: "plan" }]);
});
test("a tab in the background counts when it is looked at", async () => {
  await go(2, "https://m.youtube.com/watch?v=secret");
  assert.deepEqual(opened(), []);
  await show(2);
  assert.deepEqual(opened(), [{ id: "plan" }]);
});
test("a site that is already open isn't opened again by clicking around in it", async () => {
  for (const key of Object.keys(kept)) delete kept[key];
  tabs[0].url = "https://www.youtube.com/";
  install();
  await new Promise((done) => setTimeout(done, 20));
  await go(1, "https://www.youtube.com/watch?v=1");
  assert.deepEqual(opened(), []);
});
test("Chrome's own pages are ignored, and Kitefall being off is fine", async () => {
  await go(1, "chrome://settings/");
  assert.deepEqual(sent.splice(0), []);
  isOff = true;
  await go(1, "https://www.youtube.com/");
});
