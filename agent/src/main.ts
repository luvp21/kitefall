import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { type Chrome, openChrome } from "./browser.ts";
import { createCaller } from "./call-user.ts";
import { createCheckIn, needsUser, openSteps } from "./checkin.ts";
import { createDesk } from "./batch/desk.ts";
import { type Detail, openDetails } from "./details.ts";
import { openKnowHow } from "./know-how.ts";
import { createLearning } from "./learning.ts";
import { askedBefore, isOnlyFacts, tellMemory, NOTHING_TOLD, tellWriting, written } from "./memory.ts";
import { isOnlyWays, openWays } from "./ways.ts";
import { openCentral } from "./central.ts";
import { openTelegram } from "./telegram.ts";
import { openMetaLine, openTwilio } from "./whatsapp.ts";
import { createEveryday } from "./everyday.ts";
import { createBridge } from "./handed-tab.ts";
import { type Look, carryLooks, createReader, tellLooks } from "./first-look.ts";
import { keepGoing } from "./focus.ts";
import { openHistory } from "./history.ts";
import { planLastDates } from "./last-dates.ts";
import { listen } from "./listen.ts";
import { BUILT_IN_SKILLS, HOME as home, OWN_SKILLS } from "./paths.ts";
import { watchKey } from "./key.ts";
import { type Language, inWords, languageOf } from "./language.ts";
import { asAnswer, isOnlyAnswer, isWordless, keepAttached, onlyFiles, shareFiles } from "./attached.ts";
import { openWaiting } from "./photo-first.ts";
import { createChats } from "./chats.ts";
import { createPhone } from "./phone.ts";
import type { Office } from "./phone-app/office.ts";
import { canSandbox, readText, writeFile } from "./sandbox.ts";
import { type Health, watchMachine } from "./machine.ts";
import { createLists, openShelf } from "./lists.ts";
import { type Given, type Kept, createControl } from "./server.ts";
import { canCarryOn, leadingTo, tellEarlier, tellProgress } from "./crew/handoff.ts";
import { cut, help, readStuck } from "./lift-words.ts";
import { type Mood, createLift } from "./lift.ts";
import { hearAnswer, idleMs } from "./room.ts";
import { type Moment, readMoment, watchMoments } from "./moments.ts";
import { openPlugins } from "./plugins.ts";
import { popUp } from "./popup.ts";
import { type Ring, SNOOZE_MINUTES, createRinger } from "./ring.ts";
import { type Heard, KINDS, findNumber, numberLabel, readNumber, spokenQuestion, understand, writeMessage, writtenQuestion } from "./ring-words.ts";
import { openRoutines } from "./routines.ts";
import { openSettings } from "./settings.ts";
import { CHROME, OPEN_FOLDER, SYSTEM, isMac } from "./system.ts";
import { type Kite, cutLine, kitesOf, reachedGoal, watchCuts, writtenCut } from "./sky.ts";
import { createTellings, hasMovedOn, watchSettled } from "./settle.ts";
import { keepOwn, shareOut, takeErrands } from "./share-out.ts";
import { loadSkills } from "./skills.ts";
import { speaksOfFiles } from "./folders.ts";
import { cutTo } from "./phone-app/words.ts";
import { type Earlier, splitTasks } from "./split.ts";
import { type Source, type Task, createTasks, isFromPhone, isOver } from "./tasks.ts";
import { createTandem } from "./tandem.ts";
import { openInChrome, openTabs, withoutKeys } from "./open-tabs.ts";
import { composeLine, composeReminder, createSpeaker, forSpeaking, speak } from "./voice.ts";
import { createArrival, hungOf, sumUp } from "./arrival.ts";
import { mirrorReminders, openSharedShelf } from "./shared-shelf.ts";
import { hasWaited, noteWait, timeFor } from "./waited.ts";
import { createWebFiles } from "./web-file.ts";
import { type Reporter, doTask } from "./worker.ts";

/** What a Telegram bot may send. */
const MAX_SENT_BYTES = 50_000_000;
const SHOT_EVERY_MS = 700;
/** Someone who used the laptop this short a time ago is still doing something there. */
const BUSY_MS = 10_000;
/** After this long nobody is at the laptop, and a job may come to the front for a picture. */
const AWAY_MS = 60_000;
const LIFT_LOOKS_EVERY_MS = 1000;
const MOMENT_LOOKS_EVERY_MS = 3000;
const QUIET_SECONDS = 90;
/** "Now turn that into slides" may come much later the same day. */
const REMEMBERED_MS = 12 * 60 * 60_000;
const MAX_RECENT = 8;
const MOST_TITLE = 80;
const MAX_COPIES = 50;
/** Work that was cut off longer ago than this is left alone, as the user may have done it by now. */
const CARRIES_ON_WITHIN_MS = 6 * 60 * 60_000;
const { env } = process;
const port = Number(env.KITEFALL_PORT ?? 4747);
const allowedLocal = env.KITEFALL_ALLOW_LOCAL?.split(",") ?? [];
const [width, height] = (env.KITEFALL_SCREEN ?? (isMac ? "1440x860" : "1920x1080")).split("x").map(Number);

if (!env.SARVAM_API_KEY) throw new Error("Add SARVAM_API_KEY to the .env file first");
watchKey(join(import.meta.dirname, "../../.env"));
await mkdir(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"), { recursive: true });
await mkdir(home, { recursive: true, mode: 0o700 });
const folder = await realpath(env.KITEFALL_FOLDER ?? join(homedir(), "Kitefall"));

const webFiles = createWebFiles({ folder, allowedLocal });

/** A Chrome of Kitefall's own, started when it is first needed. */
function ownChrome(profile: string, isUnseen = false) {
  let chrome: Promise<Chrome> | null = null;
  const forget = () => { chrome = null; };
  const start = () => openChrome({ chromePath: env.KITEFALL_CHROME ?? CHROME, profile: join(home, profile), headless: env.KITEFALL_HEADLESS === "1", allowedLocal, screen: { width, height }, isUnseen, readFile: webFiles.read, onClose: forget })
    .catch((cause) => { forget(); throw cause; });
  return { get: () => (chrome ??= start()), close: async () => { await (await chrome)?.close().catch(() => { /* It was closed already. */ }); } };
}
const workChrome = ownChrome("chrome");
/** With jobs in the user's own Chrome, a second one on the screen would only be in the way. */
const readingChrome = ownChrome("reading", true);
const readPages = async (urls: string[]) => (await (settings.get().isInMyChrome ? readingChrome : workChrome).get()).readPages(urls);

const history = await openHistory(join(home, "history"));
const settings = await openSettings(join(home, "settings.json"));
const details = await openDetails(join(home, "details.json"));
const central = env.KITEFALL_SERVER ? openCentral(env.KITEFALL_SERVER, join(home, "server.json")) : null;
/** On the server if there is one, so the bot can use them while this laptop is off. */
const lists = createLists(central ? openSharedShelf(central) : await openShelf(join(home, "lists.json")));
const ways = await openWays(join(home, "ways.json"));
const knowHow = openKnowHow(OWN_SKILLS, { taken: await readdir(BUILT_IN_SKILLS) });
/** Two jobs may wait for the same thing. The user says it once, and both go on. Gives back the names of the jobs this helped. */
function answerOthers(facts: readonly Detail[]): string[] {
  return tasks.list().flatMap(({ id, title, question }) => {
    const known = question?.kind === "question" ? askedBefore(question.text, facts) : [];
    return known.length > 0 && tasks.answer(id, known.map(written).join(", ")) ? [title] : [];
  });
}
/** What they answer is kept. The board shows that as a step of the job, and the phone has to be told. */
async function keepAnswer(from: Source, question: string, answer: string): Promise<Detail[]> {
  // Nothing is learned from a file, only from what they say.
  const facts = isOnlyAnswer(answer) ? [] : await learning.hearAnswer(question, answer);
  const helped = answerOthers(facts);
  if (isFromPhone(from) && facts.length > 0) chats.of(from)?.remembered(facts.map(written), helped);
  return facts;
}
const learning = createLearning({ ways, knowHow, details, isRemembering: () => settings.get().isRemembering, tasks: () => tasks });
const speaker = createSpeaker();
const telegramLine = central ? await openTelegram(central, join(home, "telegram.json"))
  : env.TELEGRAM_BOT_TOKEN ? await openTelegram(env.TELEGRAM_BOT_TOKEN.trim(), join(home, "telegram.json")) : null;
const twilioLine = await openTwilio(env, join(home, "whatsapp.json"));
/** The first is the main chat, with pages and buttons if it can have them. */
const phoneLines = [telegramLine, twilioLine ?? (telegramLine ? null : await openMetaLine(env))].filter((line) => line !== null);
const plugins = await openPlugins(join(home, "plugins.json"));
const canRunCommands = await canSandbox(folder);
const windows = new Map<string, (mayComeForward?: boolean) => Promise<Buffer | null>>();
/** The tab each job began with in the user's own Chrome. */
const theirTabs = new Map<string, number>();
const shots = new Map<string, Buffer>();
const bridge = createBridge((panel, order) => control.tellPanel(panel, order));
const everyday = createEveryday({ bridge: () => bridge, launch: () => openInChrome(`http://127.0.0.1:${port}/`) });

/** Tabs opened by Kitefall are not a moment the user waits for. */
async function openOurTabs(id: string, urls: readonly string[]): Promise<void> {
  moments.openingTabs();
  // The extension knows where the job is, and which of the user's Chrome profiles is the right one.
  const isOpen = settings.get().isInMyChrome && everyday.isHere()
    && await everyday.openPages(urls, theirTabs.get(id) ?? null).then(() => true, (cause: Error) => { console.warn("The pages open without the extension:", cause.message); return false; });
  if (!isOpen) await openTabs(urls);
}
/** The numbered list comes first, and the pages follow it in the same order. One page needs no list. */
const openInOrder = (id: string, urls: readonly string[]) => openOurTabs(id, urls.length > 1 ? [`http://127.0.0.1:${port}/list?id=${id}`, ...urls] : urls);

/** In the Chrome the user is signed in to, if they allowed that, and otherwise in Kitefall's own. */
async function openWindowFor(task: Task, report: Reporter, signal: AbortSignal) {
  const { id, slot } = task;
  const isInTheirs = settings.get().isInMyChrome;
  if (isInTheirs && await everyday.reach(signal)) {
    if (everyday.isOld()) report.step("web", "Your Chrome still runs an older Kitefall, so this opens a window. Press Alt+B there once and it updates itself");
    const { tabId, surface, picture } = await everyday.openTab(await idleMs() < BUSY_MS, signal, tabLeftFor(task));
    windows.set(id, picture);
    theirTabs.set(id, tabId);
    return { ...surface, comeForward: async () => { if (await idleMs() >= BUSY_MS) await surface.handOver(true); } };
  }
  report.step("web", isInTheirs ? "Your own Chrome didn’t answer, so this happens in Kitefall’s" : "This happens in Kitefall’s own Chrome, where you aren’t signed in");
  const window = await (await workChrome.get()).openWindow(slot ?? 0);
  windows.set(id, () => window.page.screenshot({ type: "jpeg", quality: 70, timeout: 3000 }));
  window.page.on("close", () => windows.delete(id));
  return window.surface;
}

/** The jobs this one builds on. */
const earlierOf = (task: Task) => leadingTo(task, tasks.list());
/** The tab in the user's Chrome that the job before this one worked in, unless another job is in it now. */
function tabLeftFor(task: Task): number | null {
  const left = earlierOf(task).flatMap(({ id }) => theirTabs.get(id) ?? []).at(-1);
  if (left === undefined || !settings.get().isInMyChrome || !everyday.isHere()) return null;
  return tasks.list().some((other) => other.id !== task.id && !isOver(other) && theirTabs.get(other.id) === left) ? null : left;
}

const tasks = createTasks(
  // Skills are read for every job, as the last one may have added one.
  async (task, report, signal) => (task.rows && task.tab ? desk.run(task, report, signal) : doTask(`${task.title}\n${task.details}`, {
    folder, said: task.note.text, isFromPhone: isFromPhone(task.note.from), language: task.note.language, canRunCommands,
    others: tasks.list().filter(({ id, note }) => note.id === task.note.id && id !== task.id).map(({ title }) => title),
    earlier: tellEarlier(earlierOf(task)) + tellProgress(task), trusted: earlierOf(task).flatMap(({ list }) => (list ?? []).map(({ url }) => url)).join(" "),
    allowedLocal, report: keepGoing(report, tandem.isHolding), signal, skills: await loadSkills(), ways: ways.list(), writing: settings.get().writing, onLesson: (lesson) => learning.learn(task.id, lesson), onAnswer: (question, answer) => keepAnswer(task.note.from, question, answer), details, isHandedOver: task.tab !== null,
    // A page the user handed over is worked on alone, so its text can never reach their other accounts.
    plugins: task.tab ? [] : plugins.tools,
    readPages, keepWebFile: webFiles.keep, savePages: (pages) => history.savePages(task.id, pages),
    openTabs: async (urls) => { if (tandem.isHolding()) return false; await openInOrder(task.id, urls); return true; },
    places: { home: homedir(), store: join(home, "tidied") }, keepFile: saveNew, rowsBefore: task.rows,
    hasTabLeft: !task.tab && tabLeftFor(task) !== null,
    openSurface: async () => (task.tab ? bridge.controlTab(task.tab, signal) : openWindowFor(task, report, signal)),
  })).finally(() => keepLastPicture(task.id)),
  (list) => { history.save(list); control.showTasks(list); chats.review(list); callUser(list); tellIfSettled(list); tellIfCut(list); keepLastDates(list); void lists.review(list).catch((cause) => console.warn("A list was not updated:", cause.message)); if (isTickedElsewhere(list)) lift.stop(); },
  history.past,
);
const callUser = createCaller({ popUp, answer: tasks.answer, isQuiet: () => tandem.isHolding() });
/** Gives a file of ours a free name in the work folder. */
async function saveNew(path: string, content: string): Promise<string | null> {
  const stem = path.replace(/\.\w+$/, "");
  for (let copy = 1; copy <= MAX_COPIES; copy++) {
    const name = copy === 1 ? path : path.replace(stem, `${stem} ${copy}`);
    if (await readText(folder, name) === null) return (await writeFile(folder, name, content)).code === 0 ? name : null;
  }
  return null;
}
const desk = createDesk({ folder, bridge, add: tasks.add, save: saveNew });
const routines = await openRoutines(join(home, "later.json"), ({ title, details, said, from, isOnce, language }) => tasks.add([{ title, details }], { said, from, isRoutine: !isOnce, language }), (item, at) => ringer.add(item, at), (list) => control.showLater(list));
/** A step with a last date comes back by itself before that date, until it is ticked. */
function keepLastDates(list: readonly Task[]) {
  const { add, remove } = planLastDates(list, routines.list());
  for (const id of remove) { routines.remove(id); ringer.drop(id); }
  for (const item of add) routines.add(item);
}
const moments = watchMoments({ list: routines.list, idleMs, onMoment: ({ id }) => routines.reach(id) });
const clockWords = new Intl.DateTimeFormat("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" });

const reader = createReader(folder);
/** Things for a running list are kept there. Everything else in the message is work. */
async function give(text: string, isSpoken: boolean, from: Source, files: readonly string[] = [], sentAt = Date.now(), own = text): Promise<Given> {
  const listed = files.length === 0 ? await lists.hear(own) : null;
  if (!listed) return take(text, isSpoken, from, files, sentAt, own);
  if (!listed.work) return { now: [], later: [], listed };
  const known = new Set(tasks.list().map(({ id }) => id));
  const given = await take(listed.work, isSpoken, from, files, sentAt, listed.work);
  const started = tasks.list().find(({ id }) => !known.has(id));
  if (listed.action === "do" && started) await lists.follow(listed, started.id);
  return { ...given, listed };
}
/** Starts what can start now, and keeps the rest for its time. Returns the name of each job. */
async function take(text: string, isSpoken: boolean, from: Source, files: readonly string[] = [], sentAt = Date.now(), own = text): Promise<Given> {
  const stuck = !hasWaited({ sentAt }) && (from === "laptop" || chats.of(from)?.hasPages) && files.length === 0 ? readStuck(text) : null;
  if (stuck) { startLift(null, stuck.goal, languageOf(text), from); return { now: [], later: [], isLift: true }; }
  const looks = await reader.look(files);
  const wordless = onlyFiles(text, files);
  // "Could you send a photo of it?" is answered by the photo alone. If two jobs asked for one, its text decides.
  const askedFor = wordless && !hasWaited({ sentAt }) ? tasks.list().filter(({ question }) => question?.kind === "question" && speaksOfFiles(question.text)) : [];
  if (askedFor.length === 1 && tasks.answer(askedFor[0].id, carryLooks(asAnswer(files), looks))) return { now: [], later: [], passedOn: [askedFor[0].title] };
  if (wordless && askedFor.length === 0) {
    // It is one job whatever is in there. Only its name comes from the file.
    const [named] = looks.length === 0 ? [] : await splitTasks(text, [], sentAt, tellLooks(looks)).then(({ jobs }) => jobs, () => []);
    const title = named?.title ?? wordless.title;
    tasks.add([{ title, details: carryLooks(wordless.details, looks), due: named?.due }], { said: text, from, isSpoken, language: languageNow() });
    return { now: [title], later: [] };
  }
  const { own: theirs, now, later, rang, unseen, passedOn, noted, facts, heard, language, isChatter } = await sortOut(text, from, files, sentAt, looks, own);
  const { errands, rest } = takeErrands(now);
  if (rest.length > 0) {
    const ids = tasks.add(rest, { said: text, from, isSpoken, language });
    // Only "make it shorter" corrects something. A wish in new work is just part of that work.
    learning.offer(heard, ids[rest.findIndex(({ after }) => after.length > 0)]);
  }
  const keep = (job: Parameters<typeof tasks.leave>[0]): Kept => ({ id: tasks.leave(job), title: job.title, due: job.due });
  const kept = [...theirs, ...errands].map(keep);
  // A note is never lost, also when nobody could tell what it means.
  const isNothing = !isChatter && [now, theirs, later, rang, unseen, passedOn, noted, facts].every(({ length }) => length === 0);
  const unclear = isNothing && text.trim() ? [keep({ title: cutTo(text.trim(), MOST_TITLE), details: text.trim() })] : [];
  return { now: rest.map(({ title }) => title), later, rang, unseen, passedOn, noted, facts, kept, unclear, isChatter };
}

/** Something said straight to one job. */
function tellTask(id: string, text: string): boolean {
  const isHeard = tasks.tell(id, text);
  if (isHeard) void learning.hearAbout(id, tasks.list().find((task) => task.id === id)?.title ?? "", text);
  return isHeard;
}

/** The jobs a new message could be about: what is going on, and what was finished not long ago. */
const recentJobs = () => tasks.list().filter((task) => !isOver(task) || (task.status === "done" && task.startedAt !== null && Date.now() - (task.endedAt ?? 0) < REMEMBERED_MS)).slice(-MAX_RECENT);

/** Finds the jobs in a message, and keeps the ones for another time. What changes a job that is going on is passed on to it. */
async function sortOut(text: string, from: Source, files: readonly string[] = [], sentAt = Date.now(), looks: readonly Look[] = [], ownWords = text) {
  const recent = recentJobs();
  const [{ language, jobs, isChatter }, heard, about] = await Promise.all([
    splitTasks(text, recent.map((task): Earlier => ({ title: task.title, isGoingOn: !isOver(task), summary: task.result?.summary ?? "", waitsFor: task.question?.text ?? null, isWordless: isWordless(task.note.text) })), sentAt, tellLooks(looks)), ownWords ? learning.hear(ownWords, recent.map(({ title }) => title)) : [], ownWords ? learning.hearFacts(ownWords) : NOTHING_TOLD,
  ]);
  const noted = await learning.keepStanding(heard);
  const facts = await learning.keepFacts(about.facts);
  answerOthers(facts);
  // "From now on keep it to one page" still changes what is going on, but it is no new job. Neither is "my HOD is Dr. Mehta".
  const found = shareFiles(ownWords === text && (isOnlyWays(text, heard) || isOnlyFacts(text, about, heard)) ? jobs.filter(({ isChange }) => isChange) : jobs, files);
  const told = found.flatMap(({ about, isChange, details }) => (about !== null && isChange && tasks.tell(recent[about].id, found.length === 1 ? text : details) ? [recent[about]] : []));
  learning.offer(heard, told[0]?.id);
  const passedOn = told.map(({ title }) => title);
  const fresh = found.filter(({ about, isChange }) => about === null || !isChange || isOver(tasks.list().find(({ id }) => id === recent[about].id) ?? recent[about]));
  const { own, handed } = keepOwn(text, fresh.map(({ about, ...job }) => ({ ...job, details: carryLooks(noteWait(job, sentAt), looks), after: about === null ? [] : [recent[about].id] })));
  const waits = (job: (typeof handed)[number]) => Boolean(timeFor(job, sentAt) ?? readMoment(job.opens, job.site));
  const now = handed.filter((job) => !waits(job));
  const timed = handed.filter(waits).map((job) => { const time = timeFor(job, sentAt); return { ...job, time, moment: time ? null : readMoment(job.opens, job.site) }; });
  for (const { title, details, time, reminder, putOffDays } of timed) if (time) routines.add({ title, details, putOffDays, said: text, from, reminder, language, ...time });
  const isLate = ({ time }: (typeof timed)[number]) => Boolean(time?.isOnce && Date.parse(time.when) <= Date.now());
  const rang = timed.filter(isLate).map(({ title }) => title);
  const later = timed.filter((job) => !isLate(job)).flatMap(({ title, details, time, moment, reminder, isEachTime, putOffDays }) => {
    if (moment && moment !== "unseen") return [keepForMoment({ title, details, putOffDays, moment, reminder, isOnce: !isEachTime, said: text, from, language, when: "" })];
    if (!time) return [];
    const next = routines.list().find((item) => item.title === title && item.when === time.when)?.next;
    return [`${title} (${next ? clockWords.format(next) : "later"}${time.isOnce ? "" : ", repeats"})`];
  });
  const unseen = timed.flatMap(({ opens, moment }) => (moment === "unseen" ? [opens.trim()] : []));
  return { own, now, later, rang, unseen, passedOn, noted, facts: facts.map(written), heard, language, isChatter };
}

/** Keeps something until its moment comes, and works out the first small steps right away. Returns how it is told to the user. */
function keepForMoment(plan: Parameters<typeof routines.add>[0] & { moment: Moment }): string {
  const { title, details, moment, reminder, isOnce, language } = plan;
  const id = routines.add(plan);
  if (reminder && !reminder.person) void cut(`${title}\n${details}`, language).then((moves) => routines.prepare(id, moves), (cause) => console.warn("The first steps could not be prepared:", cause.message));
  if (moment.kind === "back") return `${title} (${isOnce ? "when you’re back" : "every time you come back"})`;
  return `${title} (${isOnce ? "when" : "every time"} you open ${moment.name}${moments.hasExtension() ? "" : ", once the Chrome extension is on"})`;
}

const lastPicture = async (id: string) => shots.get(id) ?? history.picture(id);
/** Someone may say yes to what they see on it, so it must not be from a moment ago. */
const freshPicture = async (id: string) => { if (windows.has(id)) await takeShot(id, await idleMs() > AWAY_MS); return lastPicture(id); };
/** What waited for the laptop hangs on the board until it is done. */
const arrival = createArrival((state) => control.showArrival(state), (state) => sumUp(hungOf(state, tasks.list())) === null);
/** In the Chrome they use it comes to the front, also if it is open behind other tabs. Without the extension it opens as a new tab, unless it is open already. */
async function showBoard() {
  if (env.KITEFALL_HEADLESS || await everyday.showBoard() || control.isBoardOpen()) return;
  openOutside(`http://127.0.0.1:${port}/`);
}
/** The board opens by itself for what waited. */
function showArrived(messages: Parameters<typeof arrival.open>[0]) {
  void showBoard();
  return arrival.open(messages);
}
const chats: ReturnType<typeof createChats> = createChats(phoneLines.map((line, index) => {
  const from = index === 0 ? "phone" as const : "whatsapp" as const;
  return { from, phone: createPhone({
    isHolding: () => tandem.isHolding(), isHoldingAll: () => isFromPhone(tandemFrom) && tandem.isHolding(), office: () => office, line, from, isInUse: () => chats.inUse()?.name === line.name, tasks: () => tasks, past: history.past, shot: freshPicture, listen,
    give: (text, isSpoken, files, sentAt, own) => give(text, isSpoken, from, files, sentAt, own), attach: async (name, data) => { const path = await keepAttached(folder, name, data); reader.begin(path); return path; },
    openFile: (file) => readMade(file, line.maxDocumentBytes), answerRing: answerFromPhone, arrived: showArrived, textOf: reader.peek, waiting: openWaiting(join(home, index === 0 ? "waiting-photos.json" : `waiting-photos-${from}.json`)),
  }) };
}));

/** Jobs from the laptop are answered on its speakers. Voice notes from the phone are answered with one. */
async function tellHowItWent(all: readonly Task[], news: readonly Task[], isAlone: boolean): Promise<boolean> {
  if (tandem.isHolding()) return false;
  const { from, isSpoken } = all[0].note;
  const isForPhone = isFromPhone(from);
  const phone = chats.of(from);
  if (isForPhone ? !phone || !isSpoken : !settings.get().isVoiceOn) return false;
  const line = await composeLine(all, news, all[0].note.language, isAlone);
  const recording = await speak(line, isForPhone ? "mp3" : "wav");
  // Whatever was answered in the meantime is told together with the rest, once that is over.
  if (hasMovedOn(news, tasks.list())) return false;
  // The next one is put into words while this one is heard.
  if (isForPhone) await phone?.sendVoice(recording);
  else void playLine(line, recording, () => !hasMovedOn(news, tasks.list()));
  return true;
}
const tellInTurn = createTellings();
const playLine = (line: string, recording: Buffer, isStillTrue = () => true) => speaker.play(recording, () => { const isWanted = settings.get().isVoiceOn && isStillTrue(); if (isWanted) control.showSaid(line); return isWanted; });

/** Says one of the fixed lines. In a language that has none, the English one is translated first. */
const sayLine = (line: string, language: Language, what: string) => void forSpeaking(line, language).then(async (words) => playLine(words, await speak(words, "wav"))).catch((cause) => console.error(`${what} could not be said out loud:`, cause));
/** What the user spoke last. */
const languageNow = (): Language => tasks.list().at(-1)?.note.language ?? "English";

/** Where they were started. From the phone, nothing is said into an empty room and no microphone opens. */
let liftFrom: Source = "laptop";
let tandemFrom: Source = "laptop";
let lastMood: Mood | null = null;
const logLift = (cause: unknown) => console.error("Getting started failed:", cause);
const lift = createLift({
  quietMs: Number(env.KITEFALL_QUIET_SECONDS ?? QUIET_SECONDS) * 1000, idleMs: async () => (isFromPhone(liftFrom) ? 0 : idleMs()), cut, help,
  async say(line) {
    if (isFromPhone(liftFrom) || !settings.get().isVoiceOn) return;
    const recording = await speak(await forSpeaking(line, lift.get()?.language ?? "English"), "wav");
    await speaker.play(recording, () => settings.get().isVoiceOn && lift.get()?.line === line);
  },
  hush: speaker.hush,
  // When Kitefall is muted, the microphone stays off too.
  hear: async (signal) => (settings.get().isVoiceOn && liftFrom === "laptop" ? hearAnswer(signal) : ""),
  handOver: async (job) => {
    const mine = tandem.get()?.yours;
    tandem.giveAway();
    const known = new Set(tasks.list().map(({ id }) => id));
    await give(job, liftFrom === "laptop", liftFrom);
    if (isFromPhone(liftFrom)) chats.of(liftFrom)?.follow(tasks.list().filter(({ id }) => !known.has(id)).map(({ id }) => id));
    if (mine) tasks.forget([mine.taskId]);
  },
  onDone: (id, goal) => { if (id) tasks.tickStep(id, true); else tasks.keepDone(goal.split("\n")[0]); },
  onChange(state) {
    control.showLift(state);
    if (isFromPhone(liftFrom) && lastMood === "resting" && state?.mood === "speaking") chats.of(liftFrom)?.showLift();
    lastMood = state?.mood ?? null;
  },
});
/** With one step that was picked, what the user said, or the most urgent step left. */
function startLift(taskId: string | null, goal = "", spoken?: Language, from: Source = "laptop") {
  const tellThem = isFromPhone(from) ? (line: string) => chats.of(from)?.say(line) : control.showSaid;
  liftFrom = from;
  const open = openSteps(tasks.list());
  const task = taskId ? open.find(({ id }) => id === taskId) : goal ? undefined : open[0];
  const what = goal || (task ? `${task.title}. ${task.result?.yourStep?.text}\n${task.result?.details ?? ""}` : "");
  const language = spoken ?? task?.note.language ?? languageNow();
  if (what) lift.start(what, task?.id ?? null, language).catch((cause) => { logLift(cause); tellThem(inWords(language, "That didn’t start. Try it once more.", "Abhi shuru nahi ho paya. Ek baar phir koshish karo.")); });
  else tellThem(inWords(language, "Which job is hard to start?", "Batao, kaunsa kaam shuru nahi ho raha?"));
}
/** The step was ticked by hand, so there is nothing left to start. */
function isTickedElsewhere(list: readonly Task[]): boolean {
  const now = lift.get();
  return now !== null && now.mood !== "over" && now.taskId !== null && list.find(({ id }) => id === now.taskId)?.stepDoneAt !== null;
}
const tandem = createTandem({
  tasks: tasks.list, onChange: (state) => control.showTandem(state), onBreak: () => { chats.review(tasks.list()); const held = heldCuts; heldCuts = []; showCuts(held); },
  say: (line) => { if (isFromPhone(tandemFrom)) chats.of(tandemFrom)?.say(line); else if (settings.get().isVoiceOn) sayLine(line, tandem.get()?.language ?? "English", "The break"); },
});
/** One message with the whole pile: Kitefall takes what is boring, and the user gets one job to start on. */
async function startTandem(text: string, minutes: number, files: readonly string[], from: Source = "laptop"): Promise<Given> {
  const { own, now, later, unseen, passedOn, noted, facts, language } = await sortOut(text, from, files);
  const { yours, ours } = shareOut({ own, handed: now });
  if (yours.length + ours.length === 0) return { now: [], later, unseen, passedOn, noted, facts };
  // They start on the first one. The others wait on their list.
  const [first] = yours.map((job) => ({ taskId: tasks.leave(job), title: job.title }));
  tandemFrom = from;
  tandem.start(minutes, first ?? null, language);
  if (ours.length > 0) tasks.add(ours, { said: text, from, language });
  if (first) startLift(first.taskId, "", undefined, from);
  return { now: [...yours, ...ours].map(({ title }) => title), later, unseen, passedOn, noted, facts };
}
/** Another round, with whatever is still left for the user. */
function goAgain(from: Source = "laptop") {
  const { minutes, language } = tandem.get() ?? {};
  const [next] = openSteps(tasks.list());
  if (!minutes) return;
  tandemFrom = from;
  tandem.start(minutes, next ? { taskId: next.id, title: next.title } : null, language);
  if (next) startLift(next.id, "", undefined, from);
}
const CHOICES = {
  person: [{ name: "call", label: "Call now" }, { name: "message", label: "Message" }, { name: "later", label: `In ${SNOOZE_MINUTES} min` }],
  thing: [{ name: "going", label: "Doing it now" }, { name: "later", label: `In ${SNOOZE_MINUTES} min` }, { name: "done", label: "Already done" }],
  moment: [{ name: "going", label: "Start now" }, { name: "later", label: `In ${SNOOZE_MINUTES} min` }, { name: "done", label: "Already done" }],
  checking: [{ name: "done", label: "Yes, done" }, { name: "later", label: "Not yet" }],
};
let asking = new AbortController();
const ringer = createRinger({
  numberOf: (person) => findNumber(person, details.list()), write: (ring) => writeMessage(ring, tellMemory(details.list(), details.skipped()) + tellWriting(settings.get().writing)),
  // What has a last date speaks up once more on that day.
  settle(id) { routines.settle(id); keepLastDates(tasks.list()); },
  ask(ring) {
    asking.abort();
    asking = new AbortController();
    // Whoever just opened a website is at the laptop, so the phone stays quiet.
    if (ring.round === 0 && !ring.moment) chats.inUse()?.ring(ring);
    void popUp("Kitefall", writtenQuestion(ring), CHOICES[ring.mood === "checking" ? "checking" : ring.person ? "person" : ring.moment ? "moment" : "thing"], asking.signal)
      .then((name) => { const kind = KINDS.find((item) => item === name); if (kind) return answerRing({ kind }, true); });
    void askAloud(ring, asking.signal).catch((cause) => console.error("The reminder could not be said out loud:", cause));
  },
  quiet() { asking.abort(); speaker.hush(); chats.unring(); },
  begin({ title, details: about, moves, language, putOffDays }) {
    // It goes on their list too, so stopping halfway doesn't lose it.
    const id = tasks.leave({ title, details: moves[0]?.text ?? about, putOffDays });
    liftFrom = "laptop";
    lift.start(`${title}\n${about}`, id, language, moves).catch(logLift);
  },
  handOver: ({ title, details: about, language }) => tasks.add([{ title, details: about }], { said: title, language }),
  // The last step of a job is on their list already.
  leave: ({ title, putOffDays, step }) => { if (!step) tasks.leave({ title, details: title, putOffDays }); },
  // A daily medicine is a habit and not something that was put off.
  onDone: ({ id, title, putOffDays, step }) => { if (step) tasks.tickStep(step.taskId, true); else if (routines.list().find((item) => item.id === id)?.isOnce) tasks.keepDone(title, putOffDays); },
  onChange: (state) => control.showRing(state),
});
/** Says the question and listens once. A muted Kitefall does neither, and an unclear answer changes nothing. */
async function askAloud(ring: Ring, signal: AbortSignal) {
  if (!settings.get().isVoiceOn) return;
  const line = await forSpeaking(spokenQuestion(ring), ring.language);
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
  const { person, moment } = ringer.get() ?? {};
  if (needsBoard && (person ? heard.kind === "call" || heard.kind === "message" : moment && heard.kind === "going")) void showBoard();
  return ringer.answer(heard);
}
async function answerFromPhone(text: string): Promise<string | null> {
  const ring = ringer.get();
  const heard = ring && await understand(ring, text);
  const isHabit = routines.list().some(({ id, isOnce }) => id === ring?.id && !isOnce);
  if (!ring || !heard || ringer.get()?.id !== ring.id || !await ringer.answer(heard)) return null;
  const { person, number, message } = ringer.get() ?? ring;
  const words = (english: string, hinglish: string) => inWords(ring.language, english, hinglish);
  const phone = chats.inUse();
  if (heard.kind === "call" && !number && phone?.hasPages) { await phone.askNumber(person); return ""; }
  if (heard.kind === "call") return number ? `📞 ${person}: ${number}\n${words("Tap the number to call.", "Number pe tap karke call karo.")}` : words(`I don’t have a number for ${person} yet. Add it once on the laptop.`, `${person} ka number nahi pata. Laptop pe ek baar daal do.`);
  if (heard.kind === "message") return `${words("Send this", "Ye bhej do")}:\n\n${message}${number ? `\n\nhttps://wa.me/${number.slice(1)}?text=${encodeURIComponent(message)}` : ""}`;
  if (heard.kind === "later") return words(`Okay, I’ll remind you in ${heard.minutes ?? SNOOZE_MINUTES} minutes.`, `Theek hai, ${heard.minutes ?? SNOOZE_MINUTES} minute baad yaad dilaunga.`);
  return heard.kind === "do_it" ? words("Okay, I’ll do it.", "Theek hai, main karta hoon.") : heard.kind === "going" ? words("Great. I’ll check in a bit.", "Badhiya. Thodi der mein poochunga.")
    : heard.kind === "done" && !isHabit ? writtenCut({ title: ring.title, hungDays: ring.putOffDays }, ring.language === "Hinglish") : "👍";
}
/** What was ticked off in the chat while the laptop was off isn't asked about again. */
const mirror = central && mirrorReminders({ central, list: routines.list, onDone: ({ id, at }) => { routines.heard(id, at); ringer.drop(id); } });
const ringLooks = setInterval(() => { if (mirror?.look() ?? true) routines.look(); ringer.look(); }, LIFT_LOOKS_EVERY_MS);
const momentLooks = setInterval(() => void moments.look(), MOMENT_LOOKS_EVERY_MS);
const liftLooks = setInterval(() => { tandem.look(); void lift.look().catch(logLift); }, LIFT_LOOKS_EVERY_MS);

/** The daily nudge. It stays quiet when nothing is waiting for the user. */
async function remind() {
  const open = needsUser(tasks.list());
  if (open.length === 0) return;
  chats.inUse()?.remind(open);
  if (!settings.get().isVoiceOn) return;
  const line = await composeReminder(open, languageNow());
  await playLine(line, await speak(line, "wav"));
}
const checkIn = createCheckIn(() => void remind().catch((cause) => console.error("The check-in failed:", cause)));
checkIn.setTime(settings.get().checkInAt);
const tellIfSettled = watchSettled((all, news) => void tellInTurn((isAlone) => tellHowItWent(all, news, isAlone)).catch((cause) => console.error("It could not be said out loud:", cause)), history.past);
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
  const kite = yours ?? kites[0];
  const language = tasks.list().find(({ id }) => id === kite.id)?.note.language ?? "English";
  sayLine(cutLine(kite, reached, language === "Hinglish"), language, "The cut");
}
const readMachine = watchMachine();
/** What the board on the laptop and the pages on the phone share. */
const later = { list: routines.list, remove(id: string) { const step = routines.list().find((item) => item.id === id)?.step; routines.remove(id); ringer.drop(id); if (step) tasks.stopReminding(step.taskId); } };
const learned = { list: async () => ({ ways: ways.list(), knowHow: await knowHow.list() }), settle: learning.settle, forgetWay: ways.forget, forgetKnowHow: knowHow.forget, introduce: learning.introduce };
const health = async (): Promise<Health> => ({ ...await readMachine(), phone: chats.names, canRunCommands, system: SYSTEM, isExtensionOld: everyday.isOld() });
const allSettings = {
  get: settings.get,
  async set(update: Parameters<typeof settings.set>[0]) {
    if (update.isVoiceOn === false) speaker.hush();
    const now = await settings.set(update);
    if (update.checkInAt !== undefined) checkIn.setTime(now.checkInAt);
    return now;
  },
};
const liftOrders = { get: lift.get, stop: lift.stop, done: () => void lift.done().catch(logLift), ask: () => void lift.ask().catch(logLift), answer: (text: string) => void lift.answer(text).catch(logLift) };
const openAll = async ({ id, list }: Task) => { await openOurTabs(id, (list ?? []).map(({ url }) => url)); return true; };
async function saveNumber(text: string): Promise<boolean> {
  const { person } = ringer.get() ?? {};
  const number = readNumber(text);
  if (!person || !number) return false;
  await details.add({ label: numberLabel(person), value: number });
  ringer.renumber();
  return true;
}
const office: Office = {
  tasks, later, settings: allSettings, mine: details, learned, tell: tellTask, openList: openAll, machine: health, saveNumber,
  lift: { ...liftOrders, start: (id) => startLift(id, "", undefined, "phone"), startOn: (goal) => startLift(null, goal, languageOf(goal), "phone") },
  tandem: { get: tandem.get, start: (text, minutes, files) => startTandem(text, minutes, files, "phone"), again: () => goAgain("phone"), break: tandem.takeBreak, stop: tandem.stop },
};
const control = await createControl({
  give: (text, isSpoken, files) => give(text, isSpoken, "laptop", files), attach: (name, data) => keepAttached(folder, name, data), later, page: history.page,
  arrival, moments, port, tasks, bridge, everyday, desk, machine: health, mine: details, tell: tellTask, learned,
  ring: { get: ringer.get, answer: (heard) => answerRing(heard, false), saveNumber },
  tandem: { get: tandem.get, start: startTandem, again: goAgain, break: tandem.takeBreak, stop: tandem.stop },
  lift: { ...liftOrders, start: startLift }, settings: allSettings, shot: lastPicture, showFile, findFile, openList: openAll,
});

async function takeShot(id: string, mayComeForward = false) {
  const picture = await windows.get(id)?.(mayComeForward).catch(() => null);
  if (picture) shots.set(id, picture);
}

/** The window as the task left it, for the history. */
async function keepLastPicture(id: string) {
  await takeShot(id);
  const picture = shots.get(id);
  if (picture) await history.savePicture(id, picture).catch((cause) => console.error("The last picture could not be saved:", cause));
  shots.delete(id);
  // From here on that window is the user's again.
  windows.delete(id);
}

/** Opens a folder, or a page in the user's own browser. */
function openOutside(what: string) {
  spawn(OPEN_FOLDER, [what], { detached: true, stdio: "ignore", env: withoutKeys(env) }).on("error", (cause) => console.error(`${what} could not be opened:`, cause)).unref();
}

/** Where a file of the work folder really is. Null for anything outside it, even through a link. */
async function findFile(file: string): Promise<string | null> {
  const path = await realpath(join(folder, file)).catch(() => null);
  return path?.startsWith(folder + sep) ? path : null;
}
async function readMade(file: string, most = MAX_SENT_BYTES): Promise<Buffer | null> {
  const path = await findFile(file);
  const about = path && await stat(path);
  return about && about.isFile() && about.size > 0 && about.size <= most ? readFile(path) : null;
}

/** Opens the folder a file is in. The file itself is never opened, as an agent wrote it. */
async function showFile(file: string): Promise<boolean> {
  const path = await findFile(file);
  if (!path) return false;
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
chats.start();
routines.start();
keepLastDates(tasks.list());
for (const task of tasks.list()) if (task.wasCutOff && canCarryOn(task) && Date.now() - (task.endedAt ?? 0) < CARRIES_ON_WITHIN_MS) tasks.carryOn(task.id);
console.log(`Kitefall is ready: http://127.0.0.1:${port}\nWork folder: ${folder}\nPhone: ${chats.names ?? "not set up"}\nSkills: ${(await loadSkills()).map(({ name }) => name).join(", ") || "none"}\nPlugins: ${plugins.names.join(", ") || "none"}`);
if (!canRunCommands) console.warn(isMac ? "The macOS sandbox did not start, so commands and files won't work." : "Ubuntu is blocking the sandbox, so commands and files won't work yet. See “Allow the sandbox” in agent/README.md.");

async function close() {
  control.stop();
  chats.stop();
  routines.stop();
  checkIn.stop();
  clearInterval(liftLooks);
  clearInterval(ringLooks);
  clearInterval(momentLooks);
  asking.abort();
  lift.stop();
  await plugins.close();
  speaker.hush();
  // Saved before anything is stopped, so what is going on can be picked up next time.
  await history.close();
  for (const { id } of tasks.list()) tasks.stop(id);
  await Promise.all([workChrome.close(), readingChrome.close()]);
  process.exit(0);
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
