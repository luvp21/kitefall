import { spawn } from "node:child_process";
import { mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { type Chrome, type Window, openChrome } from "./browser.ts";
import { createBridge } from "./handed-tab.ts";
import { openHistory } from "./history.ts";
import { listen } from "./listen.ts";
import { createPhone } from "./phone.ts";
import { canSandbox } from "./sandbox.ts";
import { watchMachine } from "./machine.ts";
import { createControl } from "./server.ts";
import { openSettings } from "./settings.ts";
import { watchSettled } from "./settle.ts";
import { openShare } from "./share.ts";
import { splitTasks } from "./split.ts";
import { type Task, createTasks, isOver } from "./tasks.ts";
import { openLine, readAccount } from "./twilio.ts";
import { composeLine, createSpeaker, speak } from "./voice.ts";
import { doTask } from "./worker.ts";

const SHOT_EVERY_MS = 700;
const { env } = process;
const port = Number(env.KITEFALL_PORT ?? 4747);
const home = join(homedir(), ".kitefall");
const allowedLocal = env.KITEFALL_ALLOW_LOCAL?.split(",") ?? [];
const [width, height] = (env.KITEFALL_SCREEN ?? "1920x1080").split("x").map(Number);

if (!env.SARVAM_API_KEY) throw new Error("Add SARVAM_API_KEY to the .env file first");
await mkdir(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"), { recursive: true });
await mkdir(home, { recursive: true, mode: 0o700 });
const folder = await realpath(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"));

let chrome: Promise<Chrome> | null = null;
const getChrome = () => (chrome ??= openChrome({
  chromePath: env.KITEFALL_CHROME ?? "/usr/bin/google-chrome", profile: join(home, "chrome"), headless: env.KITEFALL_HEADLESS === "1", allowedLocal, screen: { width, height },
  onClose: () => { chrome = null; },
}).catch((cause) => { chrome = null; throw cause; }));

const history = await openHistory(join(home, "history"));
const settings = await openSettings(join(home, "settings.json"));
const speaker = createSpeaker();
const account = readAccount(env);
const canRunCommands = await canSandbox(folder);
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
    folder, canRunCommands, allowedLocal, report, signal, isHandedOver: task.tab !== null,
    openSurface: async () => (task.tab ? bridge.controlTab(task.tab, signal) : openWindowFor(task)),
  }).finally(() => keepLastPicture(task.id)),
  (list) => { history.save(list); control.showTasks(list); phone?.review(list); tellIfSettled(list); },
  history.past,
);
const lastPicture = async (id: string) => shots.get(id) ?? history.picture(id);
const phone = account && createPhone({
  line: openLine(account), share: await openShare(), tasks: () => tasks, past: history.past, shot: lastPicture, listen,
  give: async (text, isSpoken) => {
    const jobs = await splitTasks(text);
    if (jobs.length > 0) tasks.add(jobs, { said: text, from: "phone", isSpoken });
    return jobs.map(({ title }) => title);
  },
});

/** Jobs from the laptop are answered on its speakers. Voice notes from the phone are answered with one. */
async function tellHowItWent(all: readonly Task[], news: readonly Task[]) {
  const { from, isSpoken } = all[0].note;
  const isForPhone = from === "phone";
  if (isForPhone ? !phone || !isSpoken : !settings.get().isVoiceOn) return;
  const line = await composeLine(all, news);
  const recording = await speak(line, isForPhone ? "mp3" : "wav");
  if (isForPhone) { await phone?.sendVoice(recording); return; }
  await speaker.play(recording, () => { const { isVoiceOn } = settings.get(); if (isVoiceOn) control.showSaid(line); return isVoiceOn; });
}
const tellIfSettled = watchSettled((all, news) => void tellHowItWent(all, news).catch((cause) => console.error("It could not be said out loud:", cause)), history.past);
const readMachine = watchMachine();
const control = await createControl({
  port, tasks, bridge, machine: async () => ({ ...await readMachine(), canRunCommands }),
  voice: { settings: settings.get, set: (isVoiceOn) => { if (!isVoiceOn) speaker.hush(); return settings.set({ isVoiceOn }); } },
  shot: lastPicture, showFile,
});

async function takeShot(id: string) {
  const picture = await windows.get(id)?.page.screenshot({ type: "jpeg", quality: 70, timeout: 3000 }).catch(() => null);
  if (picture) shots.set(id, picture);
}

/** The window as the task left it, for the history. */
async function keepLastPicture(id: string) {
  await takeShot(id);
  const picture = shots.get(id);
  if (picture) await history.savePicture(id, picture).catch((cause) => console.error("The last picture could not be saved:", cause));
  shots.delete(id);
}

/** Opens the folder a file is in. The file itself is never opened, as an agent wrote it. */
async function showFile(file: string): Promise<boolean> {
  const path = await realpath(join(folder, file)).catch(() => null);
  if (!path?.startsWith(folder + sep)) return false;
  spawn("xdg-open", [dirname(path)], { detached: true, stdio: "ignore" }).on("error", (cause) => console.error("The folder could not be opened:", cause)).unref();
  return true;
}

/** Keeps a fresh picture of every window that is being worked in. */
async function takeShots() {
  await Promise.all(tasks.list().filter((task) => !isOver(task)).map(({ id }) => takeShot(id)));
  setTimeout(() => void takeShots(), SHOT_EVERY_MS);
}

await control.start();
void takeShots();
phone?.start();
console.log(`Kitefall is ready: http://127.0.0.1:${port}\nWork folder: ${folder}\nWhatsApp: ${phone ? "connected to your number" : "not set up"}`);
if (!canRunCommands) console.warn("Ubuntu is blocking the sandbox, so commands and files won't work yet. See “Allow the sandbox” in agent/README.md.");

async function close() {
  control.stop();
  phone?.stop();
  speaker.hush();
  for (const { id } of tasks.list()) tasks.stop(id);
  await history.flush();
  await (await chrome)?.close().catch(() => { /* Chrome was closed already. */ });
  process.exit(0);
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
