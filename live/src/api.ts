import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { Limit } from "../../server/src/limits.ts";
import { Full, type Visit, type Visits, VISIT_MS } from "./visits.ts";

const MAX_BODY_BYTES = 10_000;
const COOKIE = "kitefall_visit";
const BEAT_MS = 15_000;
const text = (most: number) => z.string().trim().min(1).max(most);
const taskBody = z.object({ text: text(1000) });
const answerBody = z.object({ id: text(64), answer: text(500) });
const idBody = z.object({ id: text(64) });

class Refused extends Error {
  readonly status: number;
  readonly more: object;
  constructor(status: number, why: string, more: object = {}) { super(why); this.status = status; this.more = more; }
}
type Options = { visits: Visits; /** New visits from one address. */ newcomers: Limit };

/** Only a program on this machine may say whose request it passes on, and it writes the real address last. */
function addressOf(request: IncomingMessage): string {
  const near = request.socket.remoteAddress ?? "";
  const passedOn = request.headers["x-forwarded-for"];
  return /^(::1|(::ffff:)?127\.)/.test(near) && passedOn ? String(passedOn).split(",").at(-1)!.trim() : near;
}
const keyOf = ({ headers }: IncomingMessage) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(headers.cookie ?? "")?.[1];
function cookieOf(request: IncomingMessage, value: string, seconds: number): string {
  const isSafe = String(request.headers["x-forwarded-proto"] ?? "").startsWith("https");
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${isSafe ? "; Secure" : ""}`;
}
async function readJson<T>(request: IncomingMessage, shape: z.ZodType<T>): Promise<T> {
  // A form on another website can't send this kind without the browser asking us first.
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new Refused(415, "Send JSON");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) { size += part.length; if (size > MAX_BODY_BYTES) throw new Refused(413, "That is too long"); parts.push(part); }
  try { return shape.parse(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")); } catch { throw new Refused(400, "That could not be read. Keep it under 1,000 letters."); }
}
function send(response: ServerResponse, status: number, body: unknown) {
  if (response.headersSent || response.destroyed) return;
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));
}

/** What the page can ask for. Everything goes to the visitor's own Kitefall, and nothing else of it can be reached. */
export function createApi({ visits, newcomers }: Options) {
  function mine(request: IncomingMessage): Visit {
    const visit = visits.get(keyOf(request));
    if (!visit) throw new Refused(410, "This visit is over, and everything in it is erased.");
    return visit;
  }
  const hasJob = (visit: Visit, id: string) => { if (!visit.state().jobs.some((job) => job.id === id)) throw new Refused(404, "That job isn’t here"); };
  async function passOn(visit: Visit, path: string, body: object): Promise<unknown> {
    const answer = await visit.kitefall.post(path, body);
    const said = await answer.json();
    if (!answer.ok) throw new Refused(answer.status, z.object({ error: z.string() }).safeParse(said).data?.error ?? "That didn’t work");
    return said;
  }

  const orders: Record<string, (request: IncomingMessage, response: ServerResponse) => Promise<unknown>> = {
    "/visit": async (request, response) => {
      await readJson(request, z.object({}));
      const known = visits.get(keyOf(request));
      if (known) return known.state();
      const waitS = newcomers.take(addressOf(request));
      if (waitS) throw new Refused(429, "That was a lot of visits in a short time.", { waitS });
      const visit = await visits.begin();
      response.setHeader("Set-Cookie", cookieOf(request, visit.key, VISIT_MS / 1000));
      return visit.state();
    },
    "/task": async (request) => {
      const visit = mine(request);
      const { text: said } = await readJson(request, taskBody);
      if (!visit.takeTask()) throw new Refused(429, "That was the last task of this visit. On your own laptop there is no limit.");
      const given = await passOn(visit, "/api/tasks", { text: said, files: [], isSpoken: false }).catch((cause) => { visit.giveBack(); throw cause; });
      return z.object({ added: z.number(), later: z.array(z.string()) }).parse(given);
    },
    "/answer": async (request) => {
      const visit = mine(request);
      const { id, answer } = await readJson(request, answerBody);
      hasJob(visit, id);
      return passOn(visit, "/api/answer", { id, answer });
    },
    "/stop": async (request) => {
      const visit = mine(request);
      const { id } = await readJson(request, idBody);
      hasJob(visit, id);
      return passOn(visit, "/api/stop", { id });
    },
    "/end": async (request, response) => {
      await readJson(request, z.object({}));
      response.setHeader("Set-Cookie", cookieOf(request, "", 0));
      await visits.end(mine(request).key);
      return { ok: true };
    },
  };

  function follow(visit: Visit, response: ServerResponse) {
    // Without no-transform, a server in between may hold it back to compress it.
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
    const leave = visit.watch((state) => { response.write(`event: visit\ndata: ${JSON.stringify(state)}\n\n`); if (!state) response.end(); });
    const beat = setInterval(() => response.write(": still here\n\n"), BEAT_MS);
    response.once("close", () => { clearInterval(beat); leave(); });
  }
  async function passFile(answer: Response, response: ServerResponse, headers: Record<string, string>) {
    if (answer.status !== 200 || !answer.body) { response.writeHead(answer.status === 204 ? 204 : 404).end(); return; }
    response.writeHead(200, { ...headers, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    await pipeline(Readable.fromWeb(answer.body as never), response);
  }

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://live");
    if (request.method === "POST" && Object.hasOwn(orders, pathname)) { send(response, 200, await orders[pathname](request, response)); return; }
    if (request.method !== "GET") throw new Refused(404, "Nothing here");
    if (pathname === "/state") { send(response, 200, { visit: visits.get(keyOf(request))?.state() ?? null }); return; }
    const id = searchParams.get("id") ?? "";
    if (pathname === "/events") { follow(mine(request), response); return; }
    if (pathname === "/shot") {
      const visit = mine(request);
      hasJob(visit, id);
      await passFile(await visit.kitefall.get(`/api/shot?id=${encodeURIComponent(id)}`), response, { "Content-Type": "image/jpeg" });
      return;
    }
    if (pathname === "/file") {
      const visit = mine(request);
      hasJob(visit, id);
      const file = await visit.kitefall.get(`/api/made?id=${encodeURIComponent(id)}&file=${encodeURIComponent(searchParams.get("file") ?? "")}`);
      await passFile(file, response, { "Content-Type": "application/octet-stream", "Content-Disposition": file.headers.get("content-disposition") ?? "attachment" });
      return;
    }
    throw new Refused(404, "Nothing here");
  }

  return createServer((request, response) => {
    answer(request, response).catch((cause: Error) => {
      if (cause instanceof Full) { send(response, 503, { error: "Every place is taken right now.", freeAt: cause.freeAt }); return; }
      if (cause instanceof Refused) { send(response, cause.status, { error: cause.message, ...cause.more }); return; }
      if (!response.destroyed) console.error("A request failed:", cause.message);
      if (response.headersSent) response.destroy(); else send(response, 502, { error: "Something went wrong on our side. Try again." });
    });
  });
}
