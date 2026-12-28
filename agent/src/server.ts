import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { basename } from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { Arrival, Arrivals } from "./arrival.ts";
import { MAX_FILE, MAX_FILES, attachedPath, readName, withFiles } from "./attached.ts";
import type { Desk } from "./batch/desk.ts";
import { CannotRepeat, shownStep } from "./batch/pattern.ts";
import type { Everyday } from "./everyday.ts";
import { type Bridge, EVERYDAY, type Order, extensionId, extensionVersion, handedTab } from "./handed-tab.ts";
import { tellKeyTrouble } from "./key.ts";
import { listen } from "./listen.ts";
import type { Health } from "./machine.ts";
import { type Details, canKeep, details } from "./details.ts";
import type { Lift } from "./lift.ts";
import type { Moments } from "./moments.ts";
import type { Ring } from "./ring.ts";
import { type Listed, tellList } from "./lists.ts";
import { type Heard, KINDS } from "./ring-words.ts";
import type { Cut } from "./sky.ts";
import type { Tandem } from "./tandem.ts";
import { type Settings, settingsUpdate } from "./settings.ts";
import type { Upcoming } from "./routines.ts";
import type { KnowHow } from "./know-how.ts";
import { type Task, type Tasks, isOver } from "./tasks.ts";
import type { Way } from "./ways.ts";

const MAX_BODY = 8_000_000;
const APP = new URL("../ui/", import.meta.url);
const APP_PATHS = ["/", "/tasks", "/sky", "/you", "/list"];
/** Built files have plain names, so nothing outside the app's folder can be asked for. */
const assetPath = /^\/assets\/[\w-]+(?:\.[\w-]+)*\.(js|css|woff2|svg|png|jpg)$/;
const TYPES: Record<string, string> = { js: "text/javascript", css: "text/css", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg" };
const PAGE_RULES = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://i.ytimg.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const audioType = /^audio\/(webm|ogg|mp4|mpeg|wav)/;
const TITLE_LENGTH = 48;
const messageBody = z.object({ text: z.string().trim().max(8000), files: z.array(z.string().regex(attachedPath)).max(MAX_FILES).default([]), isSpoken: z.boolean().default(false), minutes: z.number().int().min(1).max(90).nullish(), tab: handedTab.nullish() }).refine(({ text, files }) => text !== "" || files.length > 0);
const everydayBody = z.object({ isOn: z.boolean(), version: z.string().max(20).optional() });
const notedBody = z.object({ tabId: z.number().int(), step: shownStep.optional(), saw: z.string().max(2000).optional() });
const panelBody = z.object({ panel: z.string().min(1).max(40) });
const longWait = z.object({ site: z.string().max(260), ms: z.number(), saw: z.record(z.string().max(40), z.number()) });
const tabReply = z.object({ id: z.string(), value: z.unknown().optional(), problem: z.string().max(500).optional(), waits: z.array(longWait).max(50).optional() });
const listBody = z.object({ file: z.string().regex(attachedPath), name: z.string().trim().max(80).default("") });
const shownBody = z.object({
  id: z.uuid(), steps: z.array(shownStep).min(1).max(300), path: z.string().max(2000), tookMs: z.number().min(0),
  saw: z.array(z.object({ text: z.string().max(200), isAfter: z.boolean() })).max(200),
});
const rowsBody = z.object({ id: z.uuid(), tab: handedTab });
const wayBody = z.object({ id: z.uuid(), isKept: z.boolean() });
const nameBody = z.object({ name: z.string().min(1).max(64) });
const tellBody = z.object({ id: z.uuid(), text: z.string().trim().min(1).max(2000) });
const answerBody = z.object({ id: z.string(), answer: z.string().trim().min(1).max(4000) });
const stepBody = z.object({ id: z.string(), isDone: z.boolean() });
const aboutBody = z.object({ text: z.string().trim().min(1).max(6000) });
const detailsBody = z.object({ details });
const tandemBody = z.object({ order: z.enum(["again", "break", "stop"]) });
const liftBody = z.discriminatedUnion("order", [z.object({ order: z.literal("start"), id: z.string() }), z.object({ order: z.enum(["done", "ask", "stop"]) }), z.object({ order: z.literal("answer"), text: z.string().trim().min(1).max(500) })]);
const ringBody = z.union([z.object({ id: z.string(), kind: z.enum(KINDS), minutes: z.number().int().min(1).max(720).optional() }), z.object({ id: z.string(), number: z.string().max(40) })]);
const idBody = z.object({ id: z.string() });
const listedBody = z.object({ id: z.string(), index: z.number().int().min(0), isDone: z.boolean() });
const idsBody = z.object({ ids: z.array(z.string()).max(1000) });
const fileBody = z.object({ id: z.string(), file: z.string().min(1).max(500) });

/** Finished tasks go out without their steps, and older ones without their bench. Those are only loaded when someone opens one. */
const brief = (list: readonly Task[]) => {
  const latestNote = list.at(-1)?.note.id;
  return list.map((task) => ({ ...task, stepCount: task.steps.length, steps: isOver(task) ? [] : task.steps, helpers: isOver(task) && task.note.id !== latestNote ? null : task.helpers, bench: isOver(task) && task.note.id !== latestNote ? null : task.bench }));
};

const titleOf = (text: string) => (text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH)}…` : text);

class BadRequest extends Error {}
/** What went wrong with a list is written for the user, so they get to read it. */
function tellPlainly(cause: unknown): never {
  if (!(cause instanceof CannotRepeat)) console.error("The list:", cause);
  throw new BadRequest((cause as Error).message);
}

/** Headers can only hold plain letters, so names in other scripts come encoded. */
function decodeName(header: string | string[] | undefined): string {
  try { return decodeURIComponent(String(header ?? "")); } catch { return ""; }
}

async function readBody(request: IncomingMessage, most = MAX_BODY): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > most) throw new BadRequest("That is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson<T>(request: IncomingMessage, schema: z.ZodType<T, unknown>): Promise<T> {
  // Other websites can't send JSON here without asking the browser first, which this server never allows.
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new BadRequest("Send JSON");
  try {
    return schema.parse(JSON.parse((await readBody(request)).toString("utf8")));
  } catch (cause) {
    throw cause instanceof BadRequest ? cause : new BadRequest("That request isn't valid");
  }
}

/** The names of the jobs found in a message: the ones that started, and the ones kept for later. */
export type Given = { now: string[]; later: string[]; /** What the message did with a running list. */ listed?: Listed; /** Reminders whose time had passed already, so they ring now. */ rang?: string[]; /** Jobs that were already going on and heard about a change. */ passedOn?: string[]; /** What the user wants from now on. */ noted?: string[]; /** What it now knows about them. */ facts?: string[]; /** Things Kitefall has no way to notice being opened. */ unseen?: string[]; /** On the user's own list now, as only they can do it. */ kept?: Kept[]; /** The same, for a note that could mean anything. */ unclear?: Kept[]; /** Only a greeting or thanks. */ isChatter?: boolean; isLift?: boolean };
export type Kept = { id: string; title: string; due?: string | null };
export type Pair = { get: () => Tandem | null; start: (text: string, minutes: number, files: readonly string[]) => Promise<Given>; again: () => void; break: () => void; stop: () => void };
export type Lifter = { get: () => Lift | null; start: (taskId: string) => void; done: () => void; ask: () => void; answer: (text: string) => void; stop: () => void };
type Bell = { get: () => Ring | null; answer: (heard: Heard) => Promise<boolean>; /** False if that isn't a phone number. */ saveNumber: (number: string) => Promise<boolean> };
export type Learned = { list: () => Promise<{ ways: readonly Way[]; knowHow: KnowHow[] }>; settle: (taskId: string, isKept: boolean) => Promise<boolean>; forgetWay: (id: string) => Promise<void>; forgetKnowHow: (name: string) => Promise<void>; /** Keeps everything the user tells about themselves, and gives it back in short. */ introduce: (text: string) => Promise<{ facts: string[]; noted: string[] }> };
type Options = {
  give: (text: string, isSpoken: boolean, files: readonly string[]) => Promise<Given>; /** Keeps a file from the user, and returns where it is. */ attach: (name: string, data: Buffer) => Promise<string>; later: { list: () => Upcoming[]; remove: (id: string) => void }; page: (id: string, number: number) => Promise<Buffer | null>;
  arrival: Pick<Arrivals, "get" | "putAway">; moments: Pick<Moments, "sites" | "opened" | "meet">; port: number; tasks: Tasks; bridge: Bridge; everyday: Pick<Everyday, "poll" | "met" | "leave" | "tell" | "noted">; desk: Pick<Desk, "open" | "learn" | "start">; machine: () => Promise<Health>; settings: { get: () => Settings; set: (update: Partial<Settings>) => Promise<Settings> }; mine: Details; tell: (id: string, text: string) => boolean; learned: Learned; ring: Bell; lift: Lifter; tandem: Pair; shot: (id: string) => Promise<Buffer | null>; showFile: (file: string) => Promise<boolean>; /** Where a file of the work folder really is. */ findFile: (file: string) => Promise<string | null>; openList: (task: Task) => Promise<boolean>;
};

/** The control page. Only this laptop can open it, and only this page and our own extension can give orders. */
export async function createControl({ give, attach, later, page, moments, port, tasks, bridge, everyday, desk, machine, settings, mine, tell: tellTask, learned, arrival, ring, lift, tandem, shot, showFile, findFile, openList }: Options) {
  const extension = `chrome-extension://${await extensionId()}`;
  const newest = await extensionVersion();
  let isRenewed = false;
  const panels = new Map<string, ServerResponse>();
  /** Chrome doesn't say who opens a live connection, so a panel first proves who it is and gets a ticket. */
  const tickets = new Map<string, string>();
  const watchers = new Set<ServerResponse>();
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const tell = (event: string, data: unknown) => { for (const watcher of watchers) watcher.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };

  const orders: Record<string, (request: IncomingMessage) => Promise<unknown>> = {
    "/api/tasks": async (request) => {
      const { text: said, files, isSpoken, tab, minutes } = await readJson(request, messageBody);
      const text = withFiles(said, files);
      if (tab) {
        if (request.headers.origin !== extension) throw new BadRequest("Only the extension can hand over a tab");
        return { added: tasks.add([{ title: titleOf(said || "Read what is attached"), details: text }], { said: text, tab, isSpoken }).length, later: [] };
      }
      const { now, later: kept, passedOn = [], noted = [], facts = [], unseen = [], kept: errands = [], unclear = [], isLift = false, listed } = await (minutes ? tandem.start(text, minutes, files) : give(text, isSpoken, files));
      const titles = (list: readonly Kept[]) => list.map(({ title }) => title);
      return { added: now.length, later: kept, passedOn, noted, facts, unseen, kept: titles(errands), unclear: titles(unclear), isLift, listed: listed ? tellList(listed, false) : null };
    },
    // Only this kind of content makes a browser ask first, so no other website can put files here.
    "/api/file": async (request) => {
      if (request.headers["content-type"] !== "application/octet-stream") throw new BadRequest("Send a file");
      const name = decodeName(request.headers["x-file-name"]);
      if (!readName(name)) throw new BadRequest("Kitefall can take photos, PDFs, Office files and text.");
      return { file: await attach(name, await readBody(request, MAX_FILE)) };
    },
    "/api/listen": async (request) => {
      const type = audioType.exec(request.headers["content-type"] ?? "")?.[0];
      if (!type) throw new BadRequest("Send a recording");
      return { heard: await listen(await readBody(request), type) };
    },
    "/api/panel": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can open a panel");
      const { panel } = await readJson(request, panelBody);
      moments.meet();
      const ticket = [...tickets].find(([, owner]) => owner === panel)?.[0] ?? crypto.randomUUID();
      tickets.set(ticket, panel);
      return { ticket };
    },
    "/api/tab": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can answer for a tab");
      const { waits = [], ...answer } = await readJson(request, tabReply);
      for (const { site, ms, saw } of waits) console.warn(`Waited ${(ms / 1000).toFixed(1)} s for a page of ${site || "a new tab"}: ${Object.entries(saw).map(([why, times]) => `${why} ${times}x`).join(", ")}`);
      return { ok: bridge.reply(answer) };
    },
    // Tabs in the user's own Chrome. The extension asks for what to do there, and only while they have switched it on.
    "/api/everyday": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can work in the user's Chrome");
      const { isOn, version } = await readJson(request, everydayBody);
      moments.meet();
      if (settings.get().isInMyChrome !== isOn) await settings.set({ isInMyChrome: isOn });
      if (!isOn) { everyday.leave(); return []; }
      everyday.met(version === newest);
      // After an update of Kitefall the extension starts again with its new files, once, and never in the middle of a job.
      if (version && version !== newest && !isRenewed && tasks.list().every(isOver)) { isRenewed = true; return [{ id: "renew", tabId: 0, site: null, name: "renew", args: [] }]; }
      const gone = new AbortController();
      const leave = () => gone.abort();
      request.socket.once("close", leave);
      return everyday.poll(gone.signal).finally(() => request.socket.off("close", leave));
    },
    "/api/noted": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can tell what was typed");
      everyday.noted(await readJson(request, notedBody));
      return { ok: true };
    },
    // A list, typed into the handed-over tab the way the user shows. Only the extension can show anything.
    "/api/list": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can type a list");
      const { file, name } = await readJson(request, listBody);
      return desk.open(file, name).catch(tellPlainly);
    },
    "/api/shown": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can show a row");
      const { id, ...shown } = await readJson(request, shownBody);
      return desk.learn(id, shown).catch(tellPlainly);
    },
    "/api/rows": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can type a list");
      const { id, tab } = await readJson(request, rowsBody);
      try { return { added: desk.start(id, tab) }; } catch (cause) { return tellPlainly(cause); }
    },
    // The extension compares addresses in Chrome and only says which plan came up, so no browsing ever arrives here.
    "/api/sites": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can ask this");
      return moments.sites();
    },
    "/api/opened": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can say this");
      return { ok: moments.opened((await readJson(request, idBody)).id) };
    },
    "/api/answer": async (request) => { const { id, answer } = await readJson(request, answerBody); return { ok: tasks.answer(id, answer) }; },
    "/api/settings": async (request) => { tell("settings", await settings.set(await readJson(request, settingsUpdate))); return { ok: true }; },
    "/api/step": async (request) => { const { id, isDone } = await readJson(request, stepBody); return { ok: tasks.tickStep(id, isDone) }; },
    "/api/listed": async (request) => { const { id, index, isDone } = await readJson(request, listedBody); return { ok: tasks.tickListed(id, index, isDone) }; },
    "/api/open-list": async (request) => {
      const { id } = await readJson(request, idBody);
      const task = tasks.list().find((item) => item.id === id);
      return { ok: Boolean(task?.list?.length) && await openList(task!) };
    },
    "/api/tandem": async (request) => { tandem[(await readJson(request, tandemBody)).order](); return { ok: true }; },
    "/api/lift": async (request) => {
      const given = await readJson(request, liftBody);
      if (given.order === "start") lift.start(given.id);
      else if (given.order === "answer") lift.answer(given.text);
      else lift[given.order]();
      return { ok: true };
    },
    "/api/ring": async (request) => {
      const given = await readJson(request, ringBody);
      // A tap meant for a reminder that is gone must not answer the next one.
      if (ring.get()?.id !== given.id) return { ok: false };
      if ("kind" in given) return { ok: await ring.answer(given) };
      if (!await ring.saveNumber(given.number)) throw new BadRequest("That doesn’t look like a phone number. Try all ten digits.");
      return { ok: true };
    },
    "/api/details": async (request) => {
      const { details: list } = await readJson(request, detailsBody);
      const secret = list.find((item) => !canKeep(item));
      if (secret) throw new BadRequest(`“${secret.label}” isn’t saved. Passwords, cards and ID numbers stay with you.`);
      await mine.set(list);
      return { ok: true };
    },
    // Someone telling about themselves never wants a job for it.
    "/api/about": async (request) => learned.introduce((await readJson(request, aboutBody)).text),
    "/api/tell": async (request) => { const { id, text } = await readJson(request, tellBody); return { ok: tellTask(id, text) }; },
    "/api/way": async (request) => { const { id, isKept } = await readJson(request, wayBody); return { ok: await learned.settle(id, isKept) }; },
    "/api/forget-way": async (request) => { await learned.forgetWay((await readJson(request, idBody)).id); return { ok: true }; },
    "/api/forget-know-how": async (request) => { await learned.forgetKnowHow((await readJson(request, nameBody)).name); return { ok: true }; },
    "/api/carry-on": async (request) => ({ ok: tasks.carryOn((await readJson(request, idBody)).id) }),
    "/api/stop": async (request) => ({ ok: tasks.stop((await readJson(request, idBody)).id) }),
    "/api/put-away": async () => { arrival.putAway(); return { ok: true }; },
    "/api/not-later": async (request) => { later.remove((await readJson(request, idBody)).id); return { ok: true }; },
    "/api/again": async (request) => ({ ok: tasks.again((await readJson(request, idBody)).id) }),
    "/api/forget": async (request) => { tasks.forget((await readJson(request, idsBody)).ids); return { ok: true }; },
    "/api/show-file": async (request) => {
      const { id, file } = await readJson(request, fileBody);
      const isFromTask = tasks.list().find((task) => task.id === id)?.result?.files.includes(file);
      return { ok: Boolean(isFromTask) && await showFile(file) };
    },
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const { origin, host = "" } = request.headers;
    const isOurs = hosts.includes(host) && (!origin || origin === extension || hosts.some((own) => origin === `http://${own}`));
    if (!isOurs) { response.writeHead(403).end(); return; }
    if (origin === extension) response.setHeader("Access-Control-Allow-Origin", extension);
    const { pathname, searchParams } = new URL(request.url ?? "/", `http://${host}`);
    const json = (status: number, body: unknown) => { response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };

    if (request.method === "GET" && pathname === "/api/events") {
      const ticket = searchParams.get("ticket");
      const panel = ticket ? tickets.get(ticket) : undefined;
      if (ticket && !panel) { response.writeHead(403).end(); return; }
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      response.write(`event: tasks\ndata: ${JSON.stringify(brief(tasks.list()))}\n\n`);
      response.write(`event: settings\ndata: ${JSON.stringify(settings.get())}\n\n`);
      response.write(`event: later\ndata: ${JSON.stringify(later.list())}\n\n`);
      response.write(`event: lift\ndata: ${JSON.stringify(lift.get())}\n\n`);
      response.write(`event: tandem\ndata: ${JSON.stringify(tandem.get())}\n\n`);
      response.write(`event: ring\ndata: ${JSON.stringify(ring.get())}\n\n`);
      response.write(`event: arrival\ndata: ${JSON.stringify(arrival.get())}\n\n`);
      watchers.add(response);
      if (panel) panels.set(panel, response);
      request.on("close", () => {
        watchers.delete(response);
        if (panel && panels.get(panel) === response) panels.delete(panel);
      });
      return;
    }
    if (request.method === "GET" && pathname === "/api/shot") {
      const picture = await shot(searchParams.get("id") ?? "");
      if (picture) response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }).end(picture);
      else response.writeHead(204).end();
      return;
    }
    if (request.method === "GET" && pathname === "/api/made") {
      // Only what a job handed in, and always as a download. It never opens as a page of this app.
      const file = searchParams.get("file") ?? "";
      const isFromTask = tasks.list().find((task) => task.id === searchParams.get("id"))?.result?.files.includes(file);
      const path = isFromTask ? await findFile(file) : null;
      const about = path && await stat(path).catch(() => null);
      if (!path || !about || !about.isFile()) { response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("That file isn’t in the work folder any more."); return; }
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": about.size, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(basename(path)).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
      await pipeline(createReadStream(path), response).catch((cause: Error) => console.warn("A download stopped halfway:", cause.message));
      return;
    }
    if (request.method === "GET" && pathname === "/api/details") { json(200, mine.all()); return; }
    if (request.method === "GET" && pathname === "/api/learned") { json(200, await learned.list()); return; }
    if (request.method === "GET" && pathname === "/api/page") {
      const picture = await page(searchParams.get("id") ?? "", Number(searchParams.get("n")));
      if (picture) response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" }).end(picture);
      else response.writeHead(404).end();
      return;
    }
    if (request.method === "GET" && pathname === "/api/task") {
      const task = tasks.list().find(({ id }) => id === searchParams.get("id"));
      json(task ? 200 : 404, task ?? { error: "That task is not here any more" });
      return;
    }
    if (request.method === "GET" && APP_PATHS.includes(pathname)) {
      const page = await readFile(new URL("index.html", APP)).catch(() => null);
      if (page) response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": PAGE_RULES }).end(page);
      else response.writeHead(503, { "Content-Type": "text/plain" }).end("The app isn't built yet. Run: npm run build");
      return;
    }
    const kind = request.method === "GET" ? assetPath.exec(pathname)?.[1] : undefined;
    if (kind) {
      const file = await readFile(new URL(pathname.slice(1), APP)).catch(() => null);
      if (file) response.writeHead(200, { "Content-Type": TYPES[kind], "Cache-Control": "no-cache" }).end(file);
      else response.writeHead(404).end();
      return;
    }
    if (request.method !== "POST" || !orders[pathname]) { json(404, { error: "Not found" }); return; }
    try {
      json(200, await orders[pathname](request));
    } catch (cause) {
      if (!(cause instanceof BadRequest)) console.error(`${pathname} failed:`, cause);
      json(cause instanceof BadRequest ? 400 : 502, { error: cause instanceof BadRequest ? cause.message : tellKeyTrouble(cause, "English") ?? "That didn’t reach Kitefall. Try again." });
    }
  }

  const server = createServer((request, response) => void handle(request, response).catch((cause) => { console.error("Request failed:", cause); response.destroy(); }));
  const pulse = setInterval(() => { if (watchers.size > 0) void machine().then((state) => tell("machine", state)); }, 1000);
  return {
    start: () => new Promise<void>((ready, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", ready); }),
    /** Sends an order to one side panel. False if that panel isn't open. */
    tellPanel: (panel: string, order: Order) => {
      if (panel === EVERYDAY) return everyday.tell(order);
      const response = panels.get(panel);
      response?.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
      return Boolean(response);
    },
    showTasks: (list: readonly Task[]) => tell("tasks", brief(list)),
    showLater: (list: readonly Upcoming[]) => tell("later", list),
    showTandem: (state: Tandem | null) => tell("tandem", state),
    showArrival: (state: Arrival | null) => tell("arrival", state),
    showLift: (state: Lift | null) => tell("lift", state),
    showRing: (state: Ring | null) => tell("ring", state),
    showCut: (cut: Cut) => tell("cut", cut),
    isWatched: () => watchers.size > 0,
    /** True if the board itself is open somewhere, and not only a side panel. */
    isBoardOpen: () => watchers.size > new Set(panels.values()).size,
    /** Shows what is being said out loud. */
    showSaid: (line: string) => tell("said", { line }),
    stop: () => { clearInterval(pulse); server.close(); server.closeAllConnections(); },
  };
}
