import { readFile } from "node:fs/promises";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { z } from "zod";
import { listen } from "./listen.ts";
import type { Machine } from "./machine.ts";
import { splitTasks } from "./split.ts";
import type { Task, Tasks } from "./tasks.ts";

const MAX_BODY = 8_000_000;
const PAGES: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"],
};
const audioType = /^audio\/(webm|ogg|mp4|mpeg|wav)/;
const messageBody = z.object({ text: z.string().trim().min(1).max(8000) });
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

type Options = { port: number; tasks: Tasks; machine: () => Promise<Machine>; shot: (id: string) => Buffer | null };

/** The control page. Only this laptop can open it, and only this page can give orders. */
export function createControl({ port, tasks, machine, shot }: Options) {
  const watchers = new Set<ServerResponse>();
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const tell = (event: string, data: unknown) => { for (const watcher of watchers) watcher.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };

  async function takeOrders(said: string) {
    const jobs = await splitTasks(said);
    tasks.add(jobs);
    return { heard: said, added: jobs.length };
  }

  const orders: Record<string, (request: IncomingMessage) => Promise<unknown>> = {
    "/api/tasks": async (request) => takeOrders((await readJson(request, messageBody)).text),
    "/api/voice": async (request) => {
      const type = audioType.exec(request.headers["content-type"] ?? "")?.[0];
      if (!type) throw new BadRequest("Send a recording");
      const heard = await listen(await readBody(request), type);
      return heard ? takeOrders(heard) : { heard, added: 0 };
    },
    "/api/answer": async (request) => { const { id, answer } = await readJson(request, answerBody); return { ok: tasks.answer(id, answer) }; },
    "/api/stop": async (request) => ({ ok: tasks.stop((await readJson(request, idBody)).id) }),
    "/api/clear": async (request) => { await readJson(request, z.object({})); tasks.clearFinished(); return { ok: true }; },
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const { origin, host = "" } = request.headers;
    const isOurs = hosts.includes(host) && (!origin || hosts.some((own) => origin === `http://${own}`));
    if (!isOurs) { response.writeHead(403).end(); return; }
    const { pathname, searchParams } = new URL(request.url ?? "/", `http://${host}`);
    const json = (status: number, body: unknown) => { response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };

    if (request.method === "GET" && pathname === "/api/events") {
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      response.write(`event: tasks\ndata: ${JSON.stringify(tasks.list())}\n\n`);
      watchers.add(response);
      request.on("close", () => watchers.delete(response));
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
      response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(await readFile(new URL(`../ui/${file}`, import.meta.url)));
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
    showTasks: (list: readonly Task[]) => tell("tasks", list),
    stop: () => { clearInterval(pulse); server.close(); server.closeAllConnections(); },
  };
}
