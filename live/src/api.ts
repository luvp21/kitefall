import { createHash, timingSafeEqual } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { Limit } from "../../server/src/limits.ts";
import type { Waitlist } from "./waitlist.ts";
import { Full, type Visit, type Visits, VISIT_MS } from "./visits.ts";

const MAX_BODY_BYTES = 10_000;
const COOKIE = "kitefall_visit";
/** Shows that someone came with the link that lets people in. */
const PASS = "kitefall_pass";
const PASS_LASTS_S = 14 * 24 * 60 * 60;
const BEAT_MS = 15_000;
const text = (most: number) => z.string().trim().min(1).max(most);
const taskBody = z.object({ text: text(1000) });
const answerBody = z.object({ id: text(64), answer: text(500) });
const idBody = z.object({ id: text(64) });
const keyBody = z.object({ key: text(64) });
const waitlistBody = z.object({ email: z.email().max(200), wants: z.string().trim().max(300).default("") });

class Refused extends Error {
  readonly status: number;
  readonly more: object;
  constructor(status: number, why: string, more: object = {}) { super(why); this.status = status; this.more = more; }
}
type Options = {
  visits: Visits; /** New visits from one address. */ newcomers: Limit;
  /** Only whoever comes with this key can start a visit. Without one it is open to everyone. */
  key?: string | undefined;
  waitlist: Pick<Waitlist, "add">; /** People on the waitlist, and wrong keys, from one address. */ askers: Limit;
};

/** Only a program on this machine may say whose request it passes on, and it writes the real address last. */
function addressOf(request: IncomingMessage): string {
  const near = request.socket.remoteAddress ?? "";
  const passedOn = request.headers["x-forwarded-for"];
  return /^(::1|(::ffff:)?127\.)/.test(near) && passedOn ? String(passedOn).split(",").at(-1)!.trim() : near;
}
const cookieIn = ({ headers }: IncomingMessage, name: string) => new RegExp(`(?:^|;\\s*)${name}=([\\w-]+)`).exec(headers.cookie ?? "")?.[1];
const keyOf = (request: IncomingMessage) => cookieIn(request, COOKIE);
const hashOf = (value: string) => createHash("sha256").update(value).digest();
/** Takes the same time for every wrong key, so nobody can guess it letter by letter. */
const isSame = (one: string, other: string) => timingSafeEqual(hashOf(one), hashOf(other));
function cookieOf(request: IncomingMessage, value: string, seconds: number, name = COOKIE): string {
  const isSafe = String(request.headers["x-forwarded-proto"] ?? "").startsWith("https");
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${isSafe ? "; Secure" : ""}`;
}
async function readJson<T>(request: IncomingMessage, shape: z.ZodType<T>, orElse = "That could not be read. Keep it under 1,000 letters."): Promise<T> {
  // A form on another website can't send this kind without the browser asking us first.
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new Refused(415, "Send JSON");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) { size += part.length; if (size > MAX_BODY_BYTES) throw new Refused(413, "That is too long"); parts.push(part); }
  try { return shape.parse(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")); } catch { throw new Refused(400, orElse); }
}
function send(response: ServerResponse, status: number, body: unknown) {
  if (response.headersSent || response.destroyed) return;
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));
}

/** What the page can ask for. Everything goes to the visitor's own Kitefall, and nothing else of it can be reached. */
export function createApi({ visits, newcomers, key: wanted, waitlist, askers }: Options) {
  const isLetIn = (request: IncomingMessage) => !wanted || isSame(cookieIn(request, PASS) ?? "", wanted);
  function countAsker(request: IncomingMessage) {
    const waitS = askers.take(addressOf(request));
    if (waitS) throw new Refused(429, "That was a lot in a short time. Try again in a few minutes.", { waitS });
  }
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
    "/enter": async (request, response) => {
      const { key } = await readJson(request, keyBody, "That link doesn’t open the live version.");
      if (wanted && !isSame(key, wanted)) { countAsker(request); throw new Refused(403, "That link doesn’t open the live version."); }
      if (wanted) response.setHeader("Set-Cookie", cookieOf(request, wanted, PASS_LASTS_S, PASS));
      return { ok: true };
    },
    "/waitlist": async (request) => {
      const { email, wants } = await readJson(request, waitlistBody, "That doesn’t look like an email address.");
      countAsker(request);
      if (!await waitlist.add(email, wants)) throw new Refused(503, "The waitlist is full right now.");
      return { ok: true };
    },
    "/visit": async (request, response) => {
      await readJson(request, z.object({}));
      const known = visits.get(keyOf(request));
      if (known) return known.state();
      if (!isLetIn(request)) throw new Refused(403, "The live version is open by invitation right now.");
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
    if (pathname === "/state") { send(response, 200, { visit: visits.get(keyOf(request))?.state() ?? null, isOpen: isLetIn(request) }); return; }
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
