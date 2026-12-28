import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { type Task, taskList } from "./job.ts";

const AGENT = fileURLToPath(new URL("../../agent", import.meta.url));
const STARTS_WITHIN_MS = 20_000;
const LOOKS_EVERY_MS = 150;
const STOPS_WITHIN_MS = 6000;
const ANSWERS_WITHIN_MS = 90_000;
const CONNECTS_AGAIN_MS = 500;
const SCREEN = "1440x900";
/** The only settings of ours an agent for a stranger gets to know. */
const PASSED_ON = ["PATH", "LANG", "SARVAM_API_KEY", "KITEFALL_SERVER", "KITEFALL_CHROME"] as const;

export type Phone = { link: string | null; isConnected: boolean };
type Options = { onTasks: (tasks: readonly Task[]) => void; onPhone: (phone: Partial<Phone>) => void; onGone: () => void };
export type Kitefall = { post: (path: string, body: object) => Promise<Response>; get: (path: string) => Promise<Response>; stop: () => Promise<void> };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const freePort = () => new Promise<number>((done, fail) => {
  const probe = createServer().on("error", fail).listen(0, "127.0.0.1", () => { const { port } = probe.address() as { port: number }; probe.close(() => done(port)); });
});

/** What the agent says about the phone when it starts, and when someone pressed Start there. */
export function readPhone(line: string): Partial<Phone> | null {
  const link = /https:\/\/t\.me\/\w+\?start=[\w-]+/.exec(line)?.[0];
  if (link) return { link, isConnected: false };
  return /^Telegram: (this chat is yours now|@\w+ is listening to you)/m.test(line) ? { link: null, isConnected: true } : null;
}

/** The named messages in a live connection, one after the other. */
export async function* readEvents(body: AsyncIterable<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const part of body) {
    const blocks = (rest + decoder.decode(part, { stream: true })).split("\n\n");
    rest = blocks.pop() ?? "";
    for (const block of blocks) {
      const read = (name: string) => block.split("\n").find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2) ?? "";
      yield { event: read("event"), data: read("data") };
    }
  }
}

async function makeHome(root: string): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(join(root, "visit-"));
  await mkdir(join(home, ".kitefall"), { mode: 0o700 });
  await mkdir(join(home, "Work"));
  await writeFile(join(home, ".kitefall", "settings.json"), JSON.stringify({ isVoiceOn: false }));
  await symlink(process.env.KITEFALL_TOOLBOX ?? join(homedir(), ".kitefall", "toolbox"), join(home, ".kitefall", "toolbox"));
  return home;
}
/** Takes this visit off the phone server, with whatever still waits there. */
async function leavePhone(home: string) {
  const text = await readFile(join(home, ".kitefall", "server.json"), "utf8").catch(() => null);
  if (!text) return;
  const { url, key } = z.object({ url: z.string(), key: z.string() }).parse(JSON.parse(text));
  const answer = await fetch(`${url}/v1/forget`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(5000) });
  if (!answer.ok) throw new Error(`the phone server returned ${answer.status}`);
}
async function endProcess(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const ended = new Promise((done) => child.once("exit", done));
  child.kill("SIGTERM");
  await Promise.race([ended, wait(STOPS_WITHIN_MS)]);
  // Its Chrome is in the same group, and must not outlive the visit.
  try { process.kill(-child.pid, "SIGKILL"); } catch { /* All of it ended by itself. */ }
}

/** Starts a Kitefall that belongs to one visitor: its own program, its own Chrome and its own folder. */
export async function startKitefall(root: string, { onTasks, onPhone, onGone }: Options): Promise<Kitefall> {
  const [home, port] = [await makeHome(root), await freePort()];
  const origin = `http://127.0.0.1:${port}`;
  const passed = Object.fromEntries(PASSED_ON.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
  const child = spawn(process.execPath, ["src/main.ts"], {
    cwd: AGENT, detached: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...passed, HOME: home, KITEFALL_VISIT: "1", KITEFALL_HEADLESS: "1", KITEFALL_SCREEN: SCREEN, KITEFALL_PORT: String(port), KITEFALL_FOLDER: join(home, "Work") },
  });
  const listening = new AbortController();
  let isOver = false;
  child.stdout.setEncoding("utf8").on("data", (text: string) => { const phone = readPhone(text); if (phone) onPhone(phone); });
  child.stderr.setEncoding("utf8").on("data", (text: string) => { if (!isOver) console.warn(`A visit says: ${text.trim().slice(0, 300)}`); });
  child.on("error", (cause) => console.error("A visit could not start:", cause.message));
  child.on("exit", () => { if (!isOver) onGone(); });

  async function stop() {
    if (isOver) return;
    isOver = true;
    listening.abort();
    await endProcess(child);
    await leavePhone(home).catch((cause: Error) => console.warn("A visit is still known to the phone server:", cause.message));
    await rm(home, { recursive: true, force: true, maxRetries: 3 });
  }
  async function listen() {
    while (!isOver) {
      try {
        const { body } = await fetch(`${origin}/api/events`, { signal: listening.signal });
        for await (const { event, data } of readEvents(body!)) if (event === "tasks") onTasks(taskList.parse(JSON.parse(data)));
      } catch (cause) { if (!isOver) console.warn("Lost the connection to a visit:", (cause as Error).message); }
      if (!isOver) await wait(CONNECTS_AGAIN_MS);
    }
  }

  const until = Date.now() + STARTS_WITHIN_MS;
  while (!await fetch(origin).then(({ body }) => { void body?.cancel(); return true; }, () => false)) {
    if (Date.now() > until || child.exitCode !== null) { await stop(); throw new Error("Kitefall did not start"); }
    await wait(LOOKS_EVERY_MS);
  }
  void listen();
  return {
    post: (path, body) => fetch(origin + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body), signal: AbortSignal.timeout(ANSWERS_WITHIN_MS) }),
    get: (path) => fetch(origin + path, { signal: AbortSignal.timeout(ANSWERS_WITHIN_MS) }),
    stop,
  };
}
