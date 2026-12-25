import { spawn } from "node:child_process";
import { mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { type Chrome, type Window, openChrome } from "./browser.ts";
import { createCheckIn, needsUser, openSteps } from "./checkin.ts";
import { openDetails } from "./details.ts";
import { createBridge } from "./handed-tab.ts";
import { keepGoing } from "./focus.ts";
import { openHistory } from "./history.ts";
import { listen } from "./listen.ts";
import { HOME as home } from "./paths.ts";
import { createPhone } from "./phone.ts";
import { canSandbox } from "./sandbox.ts";
import { watchMachine } from "./machine.ts";
import { type Given, createControl } from "./server.ts";
import { cut, help, readStuck } from "./lift-words.ts";
import { createLift } from "./lift.ts";
import { languageOf } from "./language.ts";
import { hearAnswer, idleMs } from "./room.ts";
import { openPlugins } from "./plugins.ts";
import { popUp } from "./popup.ts";
import { type Ring, SNOOZE_MINUTES, createRinger } from "./ring.ts";
import { type Heard, KINDS, findNumber, numberLabel, readNumber, spokenQuestion, understand, writeMessage, writtenQuestion } from "./ring-words.ts";
import { openRoutines, readGivenWhen } from "./routines.ts";
import { openSettings } from "./settings.ts";
import { CHROME, OPEN_FOLDER, SYSTEM, isMac } from "./system.ts";
import { type Kite, cutLine, kitesOf, reachedGoal, watchCuts } from "./sky.ts";
import { watchSettled } from "./settle.ts";
import { keepOwn, shareOut } from "./share-out.ts";
import { openShare } from "./share.ts";
import { loadSkills } from "./skills.ts";
import { splitTasks } from "./split.ts";
import { type Source, type Task, createTasks, isOver } from "./tasks.ts";
import { createTandem } from "./tandem.ts";
import { openTabs, withoutKeys } from "./open-tabs.ts";
import { openLine, readAccount } from "./twilio.ts";
import { composeLine, composeReminder, createSpeaker, forSpeaking, speak } from "./voice.ts";
import { doTask } from "./worker.ts";

const SHOT_EVERY_MS = 700;
const LIFT_LOOKS_EVERY_MS = 1000;
const QUIET_SECONDS = 90;
const { env } = process;
const port = Number(env.KITEFALL_PORT ?? 4747);
const allowedLocal = env.KITEFALL_ALLOW_LOCAL?.split(",") ?? [];
const [width, height] = (env.KITEFALL_SCREEN ?? (isMac ? "1440x860" : "1920x1080")).split("x").map(Number);

if (!env.SARVAM_API_KEY) throw new Error("Add SARVAM_API_KEY to the .env file first");
await mkdir(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"), { recursive: true });
await mkdir(home, { recursive: true, mode: 0o700 });
const folder = await realpath(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"));

let chrome: Promise<Chrome> | null = null;
const getChrome = () => (chrome ??= openChrome({
  chromePath: env.KITEFALL_CHROME ?? CHROME, profile: join(home, "chrome"), headless: env.KITEFALL_HEADLESS === "1", allowedLocal, screen: { width, height },
  onClose: () => { chrome = null; },
}).catch((cause) => { chrome = null; throw cause; }));

const history = await openHistory(join(home, "history"));
const settings = await openSettings(join(home, "settings.json"));
const details = await openDetails(join(home, "details.json"));
const speaker = createSpeaker();
const account = readAccount(env);
const [plugins, skills] = await Promise.all([openPlugins(join(home, "plugins.json")), loadSkills()]);
const canRunCommands = await canSandbox(folder);
const windows = new Map<string, Window>();
const shots = new Map<string, Buffer>();
const bridge = createBridge((panel, order) => control.tellPanel(panel, order));

/** The numbered list comes first, and the pages follow it in the same order. One page needs no list. */
const openInOrder = (id: string, urls: readonly string[]) => openTabs(urls.length > 1 ? [`http://127.0.0.1:${port}/list?id=${id}`, ...urls] : urls);

async function openWindowFor({ id, slot }: Task) {
  const window = await (await getChrome()).openWindow(slot ?? 0);
  windows.set(id, window);
  window.page.on("close", () => windows.delete(id));
  return window.surface;
}

const tasks = createTasks(
  (task, report, signal) => doTask(`${task.title}\n${task.details}`, {
    folder, language: languageOf(task.note.text || task.details), canRunCommands, allowedLocal, report: keepGoing(report, tandem.isHolding), signal, skills, details, isHandedOver: task.tab !== null,
    // A page the user handed over is worked on alone, so its text can never reach their other accounts.
    plugins: task.tab ? [] : plugins.tools,
    readPages: async (urls) => (await getChrome()).readPages(urls), savePages: (pages) => history.savePages(task.id, pages),
    openTabs: async (urls) => { if (tandem.isHolding()) return false; await openInOrder(task.id, urls); return true; },
    openSurface: async () => (task.tab ? bridge.controlTab(task.tab, signal) : openWindowFor(task)),
  }).finally(() => keepLastPicture(task.id)),
  (list) => { history.save(list); control.showTasks(list); phone?.review(list); tellIfSettled(list); tellIfCut(list); if (isTickedElsewhere(list)) lift.stop(); },
  history.past,
);
const routines = await openRoutines(join(home, "later.json"), ({ title, details, said, from, isOnce }) => tasks.add([{ title, details }], { said, from, isRoutine: !isOnce }), (item, at) => ringer.add(item, at), (list) => control.showLater(list));
const clockWords = new Intl.DateTimeFormat("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Starts what can start now, and keeps the rest for its time. Returns the name of each job. */
async function give(text: string, isSpoken: boolean, from: Source): Promise<Given> {
  const stuck = from === "laptop" ? readStuck(text) : null;
  if (stuck) { startLift(null, stuck.goal); return { now: [], later: [], isLift: true }; }
  const { now, later } = await sortOut(text, from);
  if (now.length > 0) tasks.add(now, { said: text, from, isSpoken });
  return { now: now.map(({ title }) => title), later };
}

/** Finds the jobs in a message, and keeps the ones for another time. */
async function sortOut(text: string, from: Source) {
  const { own, handed } = keepOwn(text, await splitTasks(text));
  const jobs = handed.map((job) => ({ ...job, time: readGivenWhen(job) }));
  const now = jobs.filter(({ time }) => !time);
  for (const { title, details, time, reminder } of jobs) if (time) routines.add({ title, details, said: text, from, reminder, ...time });
  const later = jobs.flatMap(({ title, time }) => {
    if (!time) return [];
    const next = routines.list().find((item) => item.title === title && item.when === time.when)?.next;
    return [`${title} (${next ? clockWords.format(next) : "later"}${time.isOnce ? "" : ", repeats"})`];
  });
  return { own: own.map((job) => ({ ...job, time: null })), now, later };
}

const lastPicture = async (id: string) => shots.get(id) ?? history.picture(id);
const phone = account && createPhone({
  isHolding: () => tandem.isHolding(), line: openLine(account), share: await openShare(), tasks: () => tasks, past: history.past, shot: lastPicture, listen,
  give: async (text, isSpoken) => { const { now, later } = await give(text, isSpoken, "phone"); return [...now, ...later]; },
  answerRing: answerFromPhone,
});

/** Jobs from the laptop are answered on its speakers. Voice notes from the phone are answered with one. */
async function tellHowItWent(all: readonly Task[], news: readonly Task[]) {
  if (tandem.isHolding()) return;
  const { from, isSpoken } = all[0].note;
  const isForPhone = from === "phone";
  if (isForPhone ? !phone || !isSpoken : !settings.get().isVoiceOn) return;
  const line = await composeLine(all, news);
  const recording = await speak(line, isForPhone ? "mp3" : "wav");
  if (isForPhone) { await phone?.sendVoice(recording); return; }
  await playLine(line, recording);
}
const playLine = (line: string, recording: Buffer) => speaker.play(recording, () => { const { isVoiceOn } = settings.get(); if (isVoiceOn) control.showSaid(line); return isVoiceOn; });

const logLift = (cause: unknown) => console.error("Getting started failed:", cause);
const lift = createLift({
  quietMs: Number(env.KITEFALL_QUIET_SECONDS ?? QUIET_SECONDS) * 1000, idleMs, cut, help,
  async say(line) {
    if (!settings.get().isVoiceOn) return;
    const recording = await speak(await forSpeaking(line), "wav");
    await speaker.play(recording, () => settings.get().isVoiceOn && lift.get()?.line === line);
  },
  hush: speaker.hush,
  // When Kitefall is muted, the microphone stays off too.
  hear: async (signal) => (settings.get().isVoiceOn ? hearAnswer(signal) : ""),
  handOver: async (job) => {
    const mine = tandem.get()?.yours;
    tandem.giveAway();
    await give(job, true, "laptop");
    if (mine) tasks.forget([mine.taskId]);
  },
  onDone: (id, goal) => { if (id) tasks.tickStep(id, true); else tasks.keepDone(goal.split("\n")[0]); },
  onChange: (state) => control.showLift(state),
});
/** With one step that was picked, what the user said, or the most urgent step left. */
function startLift(taskId: string | null, goal = "") {
  const open = openSteps(tasks.list());
  const task = taskId ? open.find(({ id }) => id === taskId) : goal ? undefined : open[0];
  const what = goal || (task ? `${task.title}. ${task.result?.yourStep?.text}\n${task.result?.details ?? ""}` : "");
  if (what) lift.start(what, task?.id ?? null).catch((cause) => { logLift(cause); control.showSaid("अभी शुरू नहीं हो पाया। एक बार फिर कोशिश करो।"); });
  else control.showSaid("बताओ, कौन सा काम शुरू नहीं हो रहा?");
}
/** The step was ticked by hand, so there is nothing left to start. */
function isTickedElsewhere(list: readonly Task[]): boolean {
  const now = lift.get();
  return now !== null && now.mood !== "over" && now.taskId !== null && list.find(({ id }) => id === now.taskId)?.stepDoneAt !== null;
}
const tandem = createTandem({
  tasks: tasks.list, onChange: (state) => control.showTandem(state), onBreak: () => { phone?.review(tasks.list()); const held = heldCuts; heldCuts = []; showCuts(held); },
  say: (line) => { if (settings.get().isVoiceOn) speak(line, "wav").then((recording) => playLine(line, recording)).catch((cause) => console.error("The break could not be announced:", cause)); },
});
/** One message with the whole pile: Kitefall takes what is boring, and the user gets one job to start on. */
async function startTandem(text: string, minutes: number): Promise<Given> {
  const { own, now, later } = await sortOut(text, "laptop");
  const { yours, ours } = shareOut({ own, handed: now });
  if (yours.length + ours.length === 0) return { now: [], later };
  // They start on the first one. The others wait on their list.
  const [first] = yours.map((job) => ({ taskId: tasks.leave(job), title: job.title }));
  tandem.start(minutes, first ?? null);
  if (ours.length > 0) tasks.add(ours, { said: text });
  if (first) startLift(first.taskId);
  return { now: [...yours, ...ours].map(({ title }) => title), later };
}
/** Another round, with whatever is still left for the user. */
function goAgain() {
  const { minutes } = tandem.get() ?? {};
  const [next] = openSteps(tasks.list());
  if (!minutes) return;
  tandem.start(minutes, next ? { taskId: next.id, title: next.title } : null);
  if (next) startLift(next.id);
}
const CHOICES = {
  person: [{ name: "call", label: "Call now" }, { name: "message", label: "Message" }, { name: "later", label: `In ${SNOOZE_MINUTES} min` }],
  thing: [{ name: "going", label: "Doing it now" }, { name: "later", label: `In ${SNOOZE_MINUTES} min` }, { name: "done", label: "Already done" }],
  checking: [{ name: "done", label: "Yes, done" }, { name: "later", label: "Not yet" }],
};
let asking = new AbortController();
const ringer = createRinger({
  numberOf: (person) => findNumber(person, details.list()), write: writeMessage, settle: routines.settle,
  ask(ring) {
    asking.abort();
    asking = new AbortController();
    if (ring.round === 0) phone?.ring(ring);
    void popUp("Kitefall", writtenQuestion(ring), CHOICES[ring.mood === "checking" ? "checking" : ring.person ? "person" : "thing"], asking.signal)
      .then((name) => { const kind = KINDS.find((item) => item === name); if (kind) return answerRing({ kind }, true); });
    void askAloud(ring, asking.signal).catch((cause) => console.error("The reminder could not be said out loud:", cause));
  },
  quiet() { asking.abort(); speaker.hush(); phone?.unring(); },
  handOver: ({ title, details: about }) => tasks.add([{ title, details: about }], { said: title }),
  leave: ({ title }) => { tasks.leave({ title, details: title }); },
  // A daily medicine is a habit and not something that was put off.
  onDone: ({ id, title }) => { if (routines.list().find((item) => item.id === id)?.isOnce) tasks.keepDone(title); },
  onChange: (state) => control.showRing(state),
});
/** Says the question and listens once. A muted Kitefall does neither, and an unclear answer changes nothing. */
async function askAloud(ring: Ring, signal: AbortSignal) {
  if (!settings.get().isVoiceOn) return;
  const line = ring.person ? spokenQuestion(ring) : await forSpeaking(spokenQuestion(ring));
  const recording = await speak(line, "wav");
  await speaker.play(recording, () => settings.get().isVoiceOn && !signal.aborted);
  // Only one of them can use the microphone at a time.
  if (signal.aborted || !settings.get().isVoiceOn || lift.get()?.mood === "listening") return;
  ringer.listening(true);
  const said = await hearAnswer(signal).finally(() => { if (!signal.aborted) ringer.listening(false); });
  const heard = said && !signal.aborted ? await understand(ring, said) : null;
  if (heard && !signal.aborted) await answerRing(heard, !control.isWatched());
}
/** The number to dial and the text to send are on the board, so it opens if the user isn't looking at it. */
async function answerRing(heard: Heard, needsBoard: boolean): Promise<boolean> {
  if (needsBoard && ringer.get()?.person && (heard.kind === "call" || heard.kind === "message")) openOutside(`http://127.0.0.1:${port}/`);
  return ringer.answer(heard);
}
async function answerFromPhone(text: string): Promise<string | null> {
  const ring = ringer.get();
  const heard = ring && await understand(ring, text);
  if (!ring || !heard || ringer.get()?.id !== ring.id || !await ringer.answer(heard)) return null;
  const { person, number, message } = ringer.get() ?? ring;
  if (heard.kind === "call") return number ? `📞 ${person}: ${number}\nNumber pe tap karke call karo.` : `${person} ka number nahi pata. Laptop pe ek baar daal do.`;
  if (heard.kind === "message") return `Ye bhej do:\n\n${message}${number ? `\n\nhttps://wa.me/${number.slice(1)}?text=${encodeURIComponent(message)}` : ""}`;
  if (heard.kind === "later") return `Theek hai, ${heard.minutes ?? SNOOZE_MINUTES} minute baad yaad dilaunga.`;
  return heard.kind === "do_it" ? "Theek hai, main karta hoon." : heard.kind === "going" ? "Badhiya. Thodi der mein poochunga." : "👍";
}
const ringLooks = setInterval(() => { routines.look(); ringer.look(); }, LIFT_LOOKS_EVERY_MS);
const liftLooks = setInterval(() => { tandem.look(); void lift.look().catch(logLift); }, LIFT_LOOKS_EVERY_MS);

/** The daily nudge. It stays quiet when nothing is waiting for the user. */
async function remind() {
  const open = needsUser(tasks.list());
  if (open.length === 0) return;
  phone?.remind(open);
  if (!settings.get().isVoiceOn) return;
  const line = await composeReminder(open);
  await playLine(line, await speak(line, "wav"));
}
const checkIn = createCheckIn(() => void remind().catch((cause) => console.error("The check-in failed:", cause)));
checkIn.setTime(settings.get().checkInAt);
const tellIfSettled = watchSettled((all, news) => void tellHowItWent(all, news).catch((cause) => console.error("It could not be said out loud:", cause)), history.past);
const tellIfCut = watchCuts((news) => {
  // While both work, only what the user finished may pull them out of it. The rest waits for the break.
  const [now, held] = tandem.isHolding() ? [news.filter(({ isYours }) => isYours), news.filter(({ isYours }) => !isYours)] : [news, []];
  heldCuts = [...heldCuts, ...held];
  showCuts(now);
}, history.past);
let heldCuts: Kite[] = [];
/** The moment something is off their mind. It is said out loud for what they did themselves, and when the week's goal is reached. */
function showCuts(kites: Kite[]) {
  if (kites.length === 0) return;
  const { weekGoal: goal, treat, isVoiceOn } = settings.get();
  const shown = kitesOf(tasks.list()).filter(({ id }) => !heldCuts.some((held) => held.id === id));
  const reached = reachedGoal(kites, shown, goal) ? { goal, treat } : null;
  control.showCut({ kites, reached });
  const yours = kites.find(({ isYours }) => isYours);
  // "Get me started" already says its own last line.
  const isSaid = isVoiceOn && control.isWatched() && ((yours && lift.get()?.mood !== "over") || reached);
  if (!isSaid) return;
  const line = cutLine(yours ?? kites[0], reached);
  speak(line, "wav").then((recording) => playLine(line, recording)).catch((cause) => console.error("The cut could not be said out loud:", cause));
}
const readMachine = watchMachine();
const control = await createControl({
  give: (text, isSpoken) => give(text, isSpoken, "laptop"), later: { list: routines.list, remove: (id) => { routines.remove(id); ringer.drop(id); } }, page: history.page,
  port, tasks, bridge, machine: async () => ({ ...await readMachine(), canRunCommands, system: SYSTEM }),
  mine: details,
  ring: {
    get: ringer.get, answer: (heard) => answerRing(heard, false),
    async saveNumber(text) {
      const { person } = ringer.get() ?? {};
      const number = readNumber(text);
      if (!person || !number) return false;
      await details.add({ label: numberLabel(person), value: number });
      ringer.renumber();
      return true;
    },
  },
  tandem: { get: tandem.get, start: startTandem, again: goAgain, break: tandem.takeBreak, stop: tandem.stop },
  lift: {
    get: lift.get, start: startLift, stop: lift.stop,
    done: () => void lift.done().catch(logLift), ask: () => void lift.ask().catch(logLift), answer: (text) => void lift.answer(text).catch(logLift),
  },
  settings: {
    get: settings.get,
    async set(update) {
      if (update.isVoiceOn === false) speaker.hush();
      const now = await settings.set(update);
      if (update.checkInAt !== undefined) checkIn.setTime(now.checkInAt);
      return now;
    },
  },
  shot: lastPicture, showFile,
  openList: async ({ list }) => { await openTabs((list ?? []).map(({ url }) => url)); return true; },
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

/** Opens a folder, or a page in the user's own browser. */
function openOutside(what: string) {
  spawn(OPEN_FOLDER, [what], { detached: true, stdio: "ignore", env: withoutKeys(env) }).on("error", (cause) => console.error(`${what} could not be opened:`, cause)).unref();
}

/** Opens the folder a file is in. The file itself is never opened, as an agent wrote it. */
async function showFile(file: string): Promise<boolean> {
  const path = await realpath(join(folder, file)).catch(() => null);
  if (!path?.startsWith(folder + sep)) return false;
  openOutside(dirname(path));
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
routines.start();
console.log(`Kitefall is ready: http://127.0.0.1:${port}\nWork folder: ${folder}\nWhatsApp: ${phone ? "connected to your number" : "not set up"}\nSkills: ${skills.map(({ name }) => name).join(", ") || "none"}\nPlugins: ${plugins.names.join(", ") || "none"}`);
if (!canRunCommands) console.warn(isMac ? "The macOS sandbox did not start, so commands and files won't work." : "Ubuntu is blocking the sandbox, so commands and files won't work yet. See “Allow the sandbox” in agent/README.md.");

async function close() {
  control.stop();
  phone?.stop();
  routines.stop();
  checkIn.stop();
  clearInterval(liftLooks);
  clearInterval(ringLooks);
  asking.abort();
  lift.stop();
  await plugins.close();
  speaker.hush();
  for (const { id } of tasks.list()) tasks.stop(id);
  await history.flush();
  await (await chrome)?.close().catch(() => { /* Chrome was closed already. */ });
  process.exit(0);
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
