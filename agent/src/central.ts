import { readFile, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import { useNewConnections } from "./connections.ts";

const LOOKS_EVERY_MS = 2000;
const HELLO_EVERY_MS = 8000;
/** The clock jumped by more than this between two looks, so the laptop was asleep. */
const SLEPT_MS = 12_000;
const ASK_TIMEOUT_MS = 10_000;

const saved = z.object({ url: z.string(), key: z.string() });
const link = z.object({ bot: z.string(), person: z.number().nullable(), code: z.string().optional() });
export type Link = z.infer<typeof link>;
export type Central = {
  url: string; headers: () => Promise<Record<string, string>>;
  /** Whose phone this laptop belongs to, or a new code to connect one. */
  link: () => Promise<Link>;
  /** What is kept on the server for this laptop. 409 means that it was changed there meanwhile. */
  ask: (path: string, body?: object) => Promise<{ status: number; body: unknown }>;
  /** The server doesn't know this laptop any more, so it gets a new key the next time. */
  forget: () => void;
  /** Ends when a question that is held for a long time should be asked again, as nothing may come back on the old connection. */
  renewed: () => AbortSignal;
  /** When this laptop was last opened, or Kitefall started. */
  awakeSince: () => number;
  start: () => void; stop: () => void;
};

/** Everything goes through it, so only this laptop itself may be reached without encryption. */
export function readServer(address: string): string {
  const url = URL.parse(address.trim());
  const isHere = url?.hostname === "127.0.0.1" || url?.hostname === "localhost";
  if (!url || !(url.protocol === "https:" || (url.protocol === "http:" && isHere))) throw new Error("KITEFALL_SERVER in .env has to start with https://");
  return url.origin;
}

/** The server that keeps messages while this laptop is off. The laptop calls it, and never the other way round. */
export function openCentral(address: string, file: string, { now = Date.now, looksEveryMs = LOOKS_EVERY_MS, helloEveryMs = HELLO_EVERY_MS } = {}): Central {
  const url = readServer(address);
  let key: Promise<string> | null = null;
  let held = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let isDown = false;
  let isForgotten = false;
  let lookedAt = now();
  let wokeAt = lookedAt;

  /** A message can come in before the next look, so whoever needs to know looks for themselves. True if the laptop was asleep. */
  function look(): boolean {
    const hasSlept = timer !== undefined && now() - lookedAt > SLEPT_MS;
    lookedAt = now();
    if (hasSlept) { wokeAt = lookedAt; useNewConnections(); renew(); }
    return hasSlept;
  }
  async function send(path: string, headers: Record<string, string>, body?: object): Promise<Response> {
    const response = await fetch(url + path, { method: "POST", headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ASK_TIMEOUT_MS) }).catch(() => { throw new Error("There is no connection to the Kitefall server"); });
    if (response.status === 401) forget();
    return response;
  }
  async function reach(path: string, headers: Record<string, string> = {}): Promise<unknown> {
    const response = await send(path, headers);
    if (!response.ok) throw new Error(`The Kitefall server returned ${response.status}`);
    return response.json();
  }
  async function readKey(): Promise<string> {
    const text = isForgotten ? null : await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return null; throw cause; });
    const known = text === null ? null : saved.parse(JSON.parse(text));
    if (known?.url === url) return known.key;
    const { key: fresh } = z.object({ key: z.string() }).parse(await reach("/v1/laptops"));
    await writeFile(`${file}.new`, JSON.stringify({ url, key: fresh }), { mode: 0o600 });
    await rename(`${file}.new`, file);
    isForgotten = false;
    return fresh;
  }
  const headers = async () => {
    key ??= readKey().catch((cause) => { key = null; throw cause; });
    return { Authorization: `Bearer ${await key}` };
  };
  function forget() { key = null; isForgotten = true; }
  function renew() { const old = held; held = new AbortController(); old.abort(); }

  async function hello() {
    try { await reach("/v1/here", await headers()); if (isDown) renew(); isDown = false; }
    catch { isDown = true; }
  }

  return {
    url, headers, forget,
    async ask(path, body) {
      const response = await send(path, await headers(), body);
      if (!response.ok && response.status !== 409) throw new Error(`The Kitefall server returned ${response.status}`);
      return { status: response.status, body: await response.json() };
    },
    link: async () => link.parse(await reach("/v1/link", await headers())),
    renewed: () => held.signal,
    awakeSince: () => { look(); return wokeAt; },
    start() {
      if (timer) return;
      lookedAt = now();
      let saidAt = now();
      timer = setInterval(() => {
        if (!look() && now() - saidAt < helloEveryMs) return;
        saidAt = now();
        void hello();
      }, looksEveryMs);
    },
    stop() { clearInterval(timer); timer = undefined; renew(); },
  };
}
