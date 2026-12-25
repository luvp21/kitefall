import { mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Chrome, type Window, openChrome } from "./browser.ts";
import { createBridge } from "./handed-tab.ts";
import { watchMachine } from "./machine.ts";
import { createControl } from "./server.ts";
import { type Task, createTasks } from "./tasks.ts";
import { doTask } from "./worker.ts";

const SHOT_EVERY_MS = 700;
const { env } = process;
const port = Number(env.BHAI_PORT ?? 4747);
const home = join(homedir(), ".bada-bhai");
const allowedLocal = env.BHAI_ALLOW_LOCAL?.split(",") ?? [];
const [width, height] = (env.BHAI_SCREEN ?? "1920x1080").split("x").map(Number);

if (!env.SARVAM_API_KEY) throw new Error("Add SARVAM_API_KEY to the .env file first");
await mkdir(env.BHAI_FOLDER ?? join(homedir(), "BadaBhai"), { recursive: true });
await mkdir(home, { recursive: true, mode: 0o700 });
const folder = await realpath(env.BHAI_FOLDER ?? join(homedir(), "BadaBhai"));

let chrome: Promise<Chrome> | null = null;
const getChrome = () => (chrome ??= openChrome({
  chromePath: env.BHAI_CHROME ?? "/usr/bin/google-chrome", profile: join(home, "chrome"), headless: env.BHAI_HEADLESS === "1", allowedLocal, screen: { width, height },
  onClose: () => { chrome = null; },
}).catch((cause) => { chrome = null; throw cause; }));

const windows = new Map<string, Window>();
const shots = new Map<string, Buffer>();
const bridge = createBridge((panel, order) => control.tellPanel(panel, order));

async function openWindowFor({ id, slot }: Task) {
  const window = await (await getChrome()).openWindow(slot ?? 0);
  windows.set(id, window);
  window.page.on("close", () => windows.delete(id));
  return window.surface;
}

const tasks = createTasks(
  (task, report, signal) => doTask(`${task.title}\n${task.details}`, {
    folder, allowedLocal, report, signal, isHandedOver: task.tab !== null,
    openSurface: async () => (task.tab ? bridge.controlTab(task.tab, signal) : openWindowFor(task)),
  }),
  (list) => control.showTasks(list),
);
const control = await createControl({ port, tasks, bridge, machine: watchMachine(), shot: (id) => shots.get(id) ?? null });

/** Keeps a fresh picture of every window that is being worked in. */
async function takeShots() {
  const isActive = ({ status }: Task) => status === "working" || status === "waiting";
  await Promise.all(tasks.list().filter(isActive).map(async ({ id }) => {
    const picture = await windows.get(id)?.page.screenshot({ type: "jpeg", quality: 55, timeout: 3000 }).catch(() => null);
    if (picture) shots.set(id, picture);
  }));
  setTimeout(() => void takeShots(), SHOT_EVERY_MS);
}

await control.start();
void takeShots();
console.log(`Bada Bhai is ready: http://127.0.0.1:${port}\nWork folder: ${folder}`);

async function close() {
  control.stop();
  for (const { id } of tasks.list()) tasks.stop(id);
  await (await chrome)?.close().catch(() => { /* Chrome was closed already. */ });
  process.exit(0);
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
