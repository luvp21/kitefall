import { readFile } from "node:fs/promises";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { z } from "zod";
import { type Bridge, type Order, extensionId, handedTab } from "./handed-tab.ts";
import { listen } from "./listen.ts";
import type { Machine } from "./machine.ts";
import { splitTasks } from "./split.ts";
import type { Task, Tasks } from "./tasks.ts";

const MAX_BODY = 8_000_000;
const PAGES: Record<string, [file: string, type: string]> = {
  "/": ["ui/index.html", "text/html"], "/style.css": ["ui/style.css", "text/css"], "/app.js": ["ui/app.js", "text/javascript"],
  "/board.js": ["extension/board.js", "text/javascript"], "/ledger.css": ["extension/ledger.css", "text/css"],
};
const audioType = /^audio\/(webm|ogg|mp4|mpeg|wav)/;
const TITLE_LENGTH = 70;
const messageBody = z.object({ text: z.string().trim().min(1).max(8000), tab: handedTab.nullish() });
const panelBody = z.object({ panel: z.string().min(1).max(40) });
const tabReply = z.object({ id: z.string(), value: z.unknown().optional(), problem: z.string().max(500).optional() });
const answerBody = z.object({ id: z.string(), answer: z.string().trim().min(1).max(4000) });
const idBody = z.object({ id: z.string() });

class BadRequest extends Error {}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest("That is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson<T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  // Other websites can't send JSON here without asking the browser first, which this server never allows.
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new BadRequest("Send JSON");
  try {
    return schema.parse(JSON.parse((await readBody(request)).toString("utf8")));
  } catch (cause) {
    throw cause instanceof BadRequest ? cause : new BadRequest("That request isn't valid");
  }
}

type Options = { port: number; tasks: Tasks; bridge: Bridge; machine: () => Promise<Machine>; shot: (id: string) => Buffer | null };

/** The control page. Only this laptop can open it, and only this page and our own extension can give orders. */
export async function createControl({ port, tasks, bridge, machine, shot }: Options) {
  const extension = `chrome-extension://${await extensionId()}`;
  const panels = new Map<string, ServerResponse>();
  /** Chrome doesn't say who opens a live connection, so a panel first proves who it is and gets a ticket. */
  const tickets = new Map<string, string>();
  const watchers = new Set<ServerResponse>();
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const tell = (event: string, data: unknown) => { for (const watcher of watchers) watcher.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };

  const orders: Record<string, (request: IncomingMessage) => Promise<unknown>> = {
    "/api/tasks": async (request) => {
      const { text, tab } = await readJson(request, messageBody);
      if (tab) {
        if (request.headers.origin !== extension) throw new BadRequest("Only the extension can hand over a tab");
        return { added: tasks.add([{ title: text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH)}…` : text, details: text }], tab).length };
      }
      return { added: tasks.add(await splitTasks(text)).length };
    },
    "/api/listen": async (request) => {
      const type = audioType.exec(request.headers["content-type"] ?? "")?.[0];
      if (!type) throw new BadRequest("Send a recording");
      return { heard: await listen(await readBody(request), type) };
    },
    "/api/panel": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can open a panel");
      const { panel } = await readJson(request, panelBody);
      const ticket = [...tickets].find(([, owner]) => owner === panel)?.[0] ?? crypto.randomUUID();
      tickets.set(ticket, panel);
      return { ticket };
    },
    "/api/tab": async (request) => {
      if (request.headers.origin !== extension) throw new BadRequest("Only the extension can answer for a tab");
      return { ok: bridge.reply(await readJson(request, tabReply)) };
    },
    "/api/answer": async (request) => { const { id, answer } = await readJson(request, answerBody); return { ok: tasks.answer(id, answer) }; },
    "/api/stop": async (request) => ({ ok: tasks.stop((await readJson(request, idBody)).id) }),
    "/api/clear": async (request) => { await readJson(request, z.object({})); tasks.clearFinished(); return { ok: true }; },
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
      response.write(`event: tasks\ndata: ${JSON.stringify(tasks.list())}\n\n`);
      watchers.add(response);
      if (panel) panels.set(panel, response);
      request.on("close", () => {
        watchers.delete(response);
        if (panel && panels.get(panel) === response) panels.delete(panel);
      });
      return;
    }
    if (request.method === "GET" && pathname === "/api/shot") {
      const picture = shot(searchParams.get("id") ?? "");
      if (picture) response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }).end(picture);
      else response.writeHead(204).end();
      return;
    }
    if (request.method === "GET" && PAGES[pathname]) {
      const [file, type] = PAGES[pathname];
      response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(await readFile(new URL(`../${file}`, import.meta.url)));
      return;
    }
    if (request.method !== "POST" || !orders[pathname]) { json(404, { error: "Not found" }); return; }
    try {
      json(200, await orders[pathname](request));
    } catch (cause) {
      if (!(cause instanceof BadRequest)) console.error(`${pathname} failed:`, cause);
      json(cause instanceof BadRequest ? 400 : 502, { error: cause instanceof BadRequest ? cause.message : "Bhai abhi sun nahi paaya. Ek baar phir bolo." });
    }
  }

  const server = createServer((request, response) => void handle(request, response).catch((cause) => { console.error("Request failed:", cause); response.destroy(); }));
  const pulse = setInterval(() => { if (watchers.size > 0) void machine().then((state) => tell("machine", state)); }, 1000);
  return {
    start: () => new Promise<void>((ready, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", ready); }),
    /** Sends an order to one side panel. False if that panel isn't open. */
    tellPanel: (panel: string, order: Order) => {
      const response = panels.get(panel);
      response?.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
      return Boolean(response);
    },
    showTasks: (list: readonly Task[]) => tell("tasks", list),
    stop: () => { clearInterval(pulse); server.close(); server.closeAllConnections(); },
  };
}
