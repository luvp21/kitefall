import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

type Tab = { id: number; windowId: number; url: string; active: boolean; group: number; status: string };
const BOARD = "http://127.0.0.1:4747/";
/** Windows, tabs and groups like in Chrome, to run the extension's real script. */
let tabs: Tab[] = [];
let groups: { id: number; windowId: number; title?: string }[] = [];
let lastWindow: number | null = 1;
let count = 100;
let kept: Record<string, unknown> = {};
const find = (id: number) => { const tab = tabs.find((item) => item.id === id); if (!tab) throw new Error(`No tab with id: ${id}`); return tab; };
const front = (id: number) => { const { windowId } = find(id); for (const tab of tabs) if (tab.windowId === windowId) tab.active = tab.id === id; };
const add = (windowId: number, url: string, active: boolean) => { const tab = { id: count += 1, windowId, url, active: false, group: -1, status: "complete" }; tabs.push(tab); if (active) front(tab.id); return { ...tab }; };
const event = { addListener: () => {} };
let orders: object[][] = [];
const answers = new Map<string, { value?: unknown; problem?: string }>();
let isOn = true;
Object.assign(globalThis, {
  chrome: {
    storage: { session: { get: async (key: string) => ({ [key]: kept[key] }), set: async (more: object) => { Object.assign(kept, more); } } },
    permissions: { contains: async () => isOn, onAdded: event, onRemoved: event }, alarms: { create: async () => {}, onAlarm: event },
    runtime: { id: "us", getManifest: () => ({ version: "1" }), onMessage: event }, scripting: { executeScript: async () => [{ result: null }] },
    windows: {
      create: async ({ url }: { url: string }) => { lastWindow = count += 1; return { tabs: [add(lastWindow, url, true)] }; }, update: async () => {},
      getLastFocused: async () => { if (lastWindow === null) throw new Error("No last-focused window"); return { id: lastWindow }; },
    },
    tabs: {
      onCreated: event, onRemoved: event, onUpdated: event, get: async (id: number) => ({ ...find(id) }),
      query: async ({ windowId, active }: { windowId?: number; active?: boolean }) => tabs.filter((tab) => (windowId === undefined || tab.windowId === windowId) && (!active || tab.active)).map((tab) => ({ ...tab })),
      create: async ({ windowId, url, active }: Tab) => add(windowId, url, active), remove: async (id: number) => { tabs = tabs.filter((tab) => tab.id !== id); },
      update: async (id: number, { url, active }: Partial<Tab>) => { if (url) find(id).url = url; if (active) front(id); },
      group: async ({ tabIds, groupId, createProperties }: { tabIds: number; groupId?: number; createProperties?: { windowId: number } }) => { const id = groupId ?? (count += 1); if (createProperties) groups.push({ id, ...createProperties }); find(tabIds).group = id; return id; },
      captureVisibleTab: async (windowId: number) => `picture of ${tabs.find((tab) => tab.windowId === windowId && tab.active)?.url}`,
    },
    tabGroups: { query: async ({ windowId, title }: { windowId: number; title: string }) => groups.filter((group) => group.windowId === windowId && group.title === title), update: async (id: number, { title }: { title: string }) => { Object.assign(groups.find((group) => group.id === id)!, { title }); } },
  },
  fetch: async (address: string, { body }: { body: string }) => {
    const said = JSON.parse(body);
    if (address.endsWith("/api/tab")) answers.set(said.id, said);
    if (!address.endsWith("/api/everyday")) return { ok: true, json: async () => ({ ok: true }) };
    while (orders.length === 0) await new Promise((done) => setTimeout(done, 2));
    const next = orders.shift();
    return { ok: true, json: async () => next };
  },
});
const { isOurs, listen } = await import(new URL("../extension/everyday.js", import.meta.url).href);
listen();

let named = 0;
async function order(name: string, tabId = 0, ...args: unknown[]) {
  const id = `order-${named += 1}`;
  orders.push([{ id, tabId, site: null, name, args }]);
  while (!answers.has(id)) await new Promise((done) => setTimeout(done, 2));
  const { value, problem } = answers.get(id)!;
  if (problem) throw new Error(problem);
  return value as never;
}
const windowsNow = () => new Set(tabs.map(({ windowId }) => windowId)).size;
const inFront = (windowId = 1) => tabs.find((tab) => tab.windowId === windowId && tab.active)?.url;
beforeEach(() => { tabs = []; groups = []; kept = {}; lastWindow = 1; orders = []; add(1, "https://mail.example/", true); });

test("every job is a tab in the window that is open, and all of them are in one group", async () => {
  const ids = await Promise.all([order("new", 0, false), order("new", 0, false), order("new", 0, false)]);
  assert.equal(new Set(ids).size, 3);
  assert.equal(windowsNow(), 1);
  assert.deepEqual(groups.map(({ title }) => title), ["Kitefall"]);
  assert.deepEqual(tabs.map(({ group }) => group === groups[0].id), [false, true, true, true], "the user's own tab stays out of it");
  assert.equal(await isOurs(ids[0]), true);
  assert.equal(await isOurs(tabs[0].id), false);
});

test("it stays behind what the user is doing, and behind the board", async () => {
  await order("new", 0, true);
  assert.equal(inFront(), "https://mail.example/");
  tabs = []; kept = {};
  add(1, "https://mail.example/", true); add(2, `${BOARD}tasks`, true);
  const id = await order("new", 0, false);
  assert.equal(find(id).windowId, 2, "next to the board");
  assert.equal(inFront(2), `${BOARD}tasks`);
  await order("pages", id, [`${BOARD}list?id=1`, "https://shop.example/1"]);
  const next = await order("new", 0, false);
  assert.equal(find(next).active, true, "a list of pages is not the board");
});

test("the board comes to the front wherever it is, and opens only if there is none", async () => {
  add(2, `${BOARD}list?id=1`, true); add(2, `${BOARD}tasks`, false); add(2, "https://video.example/", true);
  await order("board");
  assert.equal(inFront(2), BOARD, "it was left on another page of the board");
  add(2, "https://video.example/2", true);
  await order("board");
  assert.equal(inFront(2), BOARD);
  assert.equal(tabs.filter(({ url }) => url === BOARD).length, 1);
  tabs = []; add(1, "https://mail.example/", true);
  await order("board");
  assert.equal(inFront(), BOARD);
  assert.equal(windowsNow(), 1);
});

test("a new window is only opened when there is none", async () => {
  tabs = []; lastWindow = null;
  await order("new", 0, false);
  await order("new", 0, false);
  assert.equal(windowsNow(), 1);
});

test("the pages it found come in order, and its own tab goes if nothing was changed there", async () => {
  const id = await order("new", 0, false);
  await order("open", id, "https://shop.example/list");
  await order("pages", id, ["https://shop.example/1", "https://shop.example/2"]);
  await order("rest", id);
  assert.deepEqual(tabs.map(({ url }) => url), ["https://mail.example/", "https://shop.example/1", "https://shop.example/2"]);
  assert.equal(inFront(), "https://shop.example/1");
  assert.equal(windowsNow(), 1);
});

test("a tab with a filled cart or form stays, also when pages were opened", async () => {
  const id = await order("new", 0, false);
  await order("open", id, "https://shop.example/cart");
  await order("press", id, 1, "click", true);
  await order("pages", id, ["https://shop.example/1"]);
  await order("rest", id);
  assert.ok(tabs.some(({ url }) => url === "https://shop.example/cart"));
});

test("a picture never shows another tab, and nothing moves while someone is there", async () => {
  const id = await order("new", 0, true);
  await order("open", id, "https://shop.example/");
  assert.equal(await order("picture", id, false), null);
  assert.equal(await order("picture", id, true), "picture of https://shop.example/");
  assert.equal(inFront(), "https://mail.example/", "and the tab from before is back");
});

test("orders for a tab that was closed are refused", async () => {
  await assert.rejects(order("read", 12345), /was closed/);
  isOn = false;
  orders.push([]);
});
