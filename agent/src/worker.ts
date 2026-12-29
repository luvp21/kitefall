import { stat } from "node:fs/promises";
import { join } from "node:path";
import { missed } from "./aim.ts";
import { createChoosing } from "./choosing.ts";
import { createFillIn } from "./fill-in.ts";
import { createListFirst } from "./batch/list-first.ts";
import { createOwnList } from "./batch/own-list.ts";
import type { Rows, Save } from "./batch/typing.ts";
import { setTimeout } from "node:timers/promises";
import { USE_ATTACH, createAttachFile } from "./attach/attach-file.ts";
import { type Bench, describeChange, lastLines, readChecks } from "./bench.ts";
import { type Check, checkWork, tellFixes } from "./crew/checker.ts";
import { HELPERS_TOOL, type Helper, readBriefs, sendHelpers, tellLead } from "./crew/helpers.ts";
import { KEEP_PRIVATE, type Library, createLookups, siteOf } from "./crew/lookups.ts";
import { PLAN_TOOL, type Plan, allDone, movedTo, readPlan, withPlanStep } from "./crew/plan.ts";
import { type Closed, heardNow, takeTurns } from "./crew/turns.ts";
import { SCRIPTS, WRITING, type Writing } from "./document-ai.ts";
import { askHere } from "./ask-here.ts";
import { THEIRS, markAfter, markFor, markToApprove, markToAsk } from "./circle.ts";
import { isPlainlyRight } from "./crew/quick-check.ts";
import { answersAll, commandDeservesMore, deservesMore, leadsOn, onlyLooks } from "./decide.ts";
import { createPatience } from "./crew/patience.ts";
import { type ElementFacts, deletesFiles, describeDelete, fillsCart, isOwnCleanup, isPayment, isPrivateField, isPublicUrl, isSimple, isUnclear, mayLeadOn, nameIn, needsYes, savesFile, signsIn } from "./gate.ts";
import { readLastDate } from "./last-dates.ts";
import { readVideo, writeTranscript } from "./lecture.ts";
import { type Listed, createLinks } from "./links.ts";
import { type Language, inWords, withoutDashes } from "./language.ts";
import type { PluginTool } from "./plugins.ts";
import { MAX_PAGES, canPreview, makePreview } from "./preview.ts";
import { blanksIn, findBlanks, tellBlanks } from "./blanks.ts";
import { type Detail, type Details, carriesDetails, isContact, leftOut } from "./details.ts";
import { askedBefore, tellMemory, tellWriting, written as writtenFact } from "./memory.ts";
import { type Did, type Lesson, isKeepable } from "./know-how.ts";
import { type PaperForm, fillForm, openForm, readAnswers, tellFilled, tellForm } from "./paper-form.ts";
import { type Put, readBack, tellLost, withPut, showPuts } from "./read-back.ts";
import { readDocument } from "./read-document.ts";
import type { Move, nextMove } from "./sarvam.ts";
import { type StillRunning, describeRunning, inPlainPlaces, readText, run, workPath, writeFile } from "./sandbox.ts";
import { stayWith, tellCheck } from "./person-check.ts";
import { fieldOf, placeOf } from "./places.ts";
import { standsFor, tellScrolled } from "./standing.ts";
import type { Surface } from "./surface.ts";
import { askByWhen } from "./by-when.ts"; import { createOpenings } from "./openings.ts";
import { createTravel } from "./travel.ts";
import { createShutSites, tellShut } from "./shut-sites.ts";
import { type Skill, surelyNeeded } from "./skills.ts";
import { CHANGED, type StepKind, type Task } from "./tasks.ts";
import { NOT_HERE, checksAtMost, mayUse, visitRules } from "./visit.ts";
import { LOOK_TOOL, NEEDS_FILES, NEEDS_OWN_WINDOW, NEEDS_SANDBOX, TAB_LEFT, TOOLS, instructions } from "./tools.ts";
import { tellHopeless } from "./crew/pages-read.ts";
import { canSearch } from "./search.ts";
import { ASK_FIRST, createCompared, isOnlyAQuestion, isOnlyWaiting } from "./ask-first.ts";
import { ASK_INSTEAD, createFolders, isBareNote, speaksOfFiles } from "./folders.ts";
import { createSaveCopy } from "./save-copy.ts";
import { createTidy } from "./tidy.ts";
import { type LeftKind, readKind } from "./left-to.ts";
import { type Way, tellWays } from "./ways.ts";
import { readDetails, videoId } from "./youtube.ts";
import { NOT_AN_ENGINE, isSearchEngine } from "./search-engines.ts";
import { sortHanded, tellPick } from "./handed-files.ts";
import { isWebFile, keepDownloaded } from "./web-file.ts";
import { type WaitForFile, patienceFor, takeSaved, untilLeft } from "./saved-file.ts";

const MAX_STEPS = 45;
/** A wait this long is shown among the steps. */
const WORTH_TELLING_MS = 90_000;
const FIRST_LOOK = 18;
const MAX_TOKENS = 3_000_000;
const SETTLE_MS = 600;
const MAX_OUTPUT = 6000;
const SHOW_OUTPUT_EVERY_MS = 250;
/** Without a search, more rounds are mostly more guesses at the same few sites. */
const [ENOUGH_LOOKUPS, MAX_LOOKUPS] = canSearch() ? [5, 9] : [3, 6];
/** One look, and one more after repairs. A third rarely found anything new. */
const MAX_CHECKS = 2;
/** Where the agent keeps its scripts and trial pictures. */
const OWN_PLACES = /(^|\/)\.[^/]+\//;
/** What the first ones could not find without a search, the next ones can't find either. */
const MAX_ROUNDS_OF_HELPERS = canSearch() ? 2 : 1;
const OWN_SCRIPT = /\.scripts\/[\w.-]+/g;
const MAX_SCRIPTS = 2;
/** What came from websites or went to them is never learned from. A page could teach it something harmful. */
const OUTSIDE = new Set<StepKind>(["search", "web", "press", "type", "plugin"]);

/** `canSkip` marks tidying up, which can be left undone. */
export type Question = { kind: "approve" | "question" | "takeover"; text: string; detail?: string; canSkip?: boolean };
export type Reporter = {
  step: (kind: StepKind, text: string, detail?: string) => void;
  /** Puts a file change, a test result or a command's output where the user can see it. */
  show: (part: Partial<Bench>) => void;
  /** Keeps pages in the order the user should look at them. */
  list: (pages: Listed[]) => void;
  /** Shows the plan, the helpers and the check on the board. */
  crew: (part: Partial<Pick<Task, "plan" | "helpers" | "check">>) => void;
  used: (tokens: number) => void;
  /** Shows how far a list is that is typed into a page. */
  rows: (rows: Rows) => void;
  /** What the user said about this job since the last time it was asked. */
  hear: () => readonly string[];
  /** Resolves with the user's answer. For approvals, "yes" is the only yes. */
  /** `settled` answers it too, for what can be seen to be over. */
  ask: (question: Question, settled?: Promise<string>) => Promise<string>;
};
export type Result = { isDone: boolean; summary: string; details: string; files: string[]; yourStep?: { text: string; minutes: number; lastDate: string | null; /** What is left, for the label. */ kind?: LeftKind } | null };
type Context = { folder: string; /** How the user likes things done. */ ways: readonly Way[]; /** Something they wrote themselves. */ writing?: string; /** Hears what they answered, to remember it. Gives back what was kept. */ onAnswer?: (question: string, answer: string) => Promise<readonly Detail[]>; /** Told once, about a job that was done with the user's own files and passed its check. */ onLesson?: (lesson: Lesson) => void; /** The user's own message. */ said: string; /** Set if they wrote from their phone, where every finished file is sent. */ isFromPhone?: boolean; /** Stands in for the model in tests. */ think?: typeof nextMove; /** Other jobs from the same message. Somebody else does those. */ others: readonly string[]; /** What earlier jobs pass on, or how far this one had come. */ earlier: string; /** Links the user already has from earlier jobs. */ trusted: string; language: Language; canRunCommands: boolean; isHandedOver: boolean; /** The tab of the job before this one is still open. */ hasTabLeft?: boolean; /** A quick model that settles what the rules can't, and only ever saves time or a question. */ judge?: { leadsOn: typeof leadsOn; onlyLooks: typeof onlyLooks; answersAll: typeof answersAll; deservesMore: typeof deservesMore; commandDeservesMore: typeof commandDeservesMore }; openSurface: () => Promise<Surface>; allowedLocal: readonly string[]; report: Reporter; signal: AbortSignal; skills: readonly Skill[]; plugins: readonly PluginTool[]; details: Details; readPages: (urls: string[]) => Promise<string>; /** Puts a file from a public website in the work folder and tells where. */ keepWebFile: (url: string, signal: AbortSignal) => Promise<string>; savePages: (pages: Buffer[]) => Promise<void>; /** False if the user is busy, so nothing was opened. */ openTabs: (urls: string[]) => Promise<boolean>; /** The user's home, and where the way back from tidying is kept. */ places: { home: string; store: string }; /** Keeps a file under a free name in the work folder. */ keepFile: Save; /** How far a list was typed before Kitefall was closed. */ rowsBefore: Rows | null };

const words = (value: unknown) => (typeof value === "string" ? value : "");
const MOST_CHOICES = 4;
const choicesOf = (value: unknown) => (Array.isArray(value) ? value.map(words).map((choice) => choice.trim()).filter(Boolean).slice(0, MOST_CHOICES) : []);
const told = (value: unknown) => withoutDashes(words(value));
const short = (value: string, length = 70) => (value.length > length ? `${value.slice(0, length - 1)}…` : value);
const REFUSED = "The user said NO. It was not done. Do not try it another way. Finish, or carry on with the rest.";
const PRESSED_BY_THEM = "Not pressed by you: while they were asked, the user pressed it themselves, or went on to another page. That counts as their yes. Look at the page now, and go on from there. Don't do the same step again if it went through.";
const SET_ASIDE = "Not done. Instead of a yes or a no, the user said something new, which you hear next. Do that first. If this step is still right after it, try it again and they are asked again.";

/** Pieces it cut out of a photo to look at them again. */
const MOST_OWN_READS = 2;
const READ_ENOUGH = "Not read again. More looks at the same photo don't make it clearer, and each one costs the user money. Go on with what was read first, and name what is unclear in finish so the user can check it on the paper.";
const IS_PICTURE = /\.(jpe?g|png|webp|tiff?|bmp)$/i;
const MAX_STEP_MINUTES = 60;
function readYourStep({ your_step: text, your_minutes: minutes, your_last_date: lastDate, still_to_do: kind }: Record<string, unknown>): Result["yourStep"] {
  if (!told(text)) return null;
  return { text: told(text), minutes: Math.min(MAX_STEP_MINUTES, Math.max(1, Math.round(Number(minutes)) || 1)), lastDate: readLastDate(lastDate), kind: readKind(kind) ?? "other" };
}

export async function doTask(task: string, { folder, ways, writing = "", onAnswer, onLesson, said, isFromPhone = false, others, think, earlier, trusted, language, canRunCommands, isHandedOver, hasTabLeft = false, judge = { leadsOn, onlyLooks, answersAll, deservesMore, commandDeservesMore }, openSurface, allowedLocal, report, signal, skills, plugins, details, readPages, keepWebFile, savePages, openTabs, places, keepFile, rowsBefore }: Context): Promise<Result> {
  // With the sandbox blocked, offering these would only waste steps on certain failures.
  const ownTools = TOOLS.filter(({ function: { name } }) => mayUse(name) && (canRunCommands || !NEEDS_FILES.includes(name)) && (!isHandedOver || !NEEDS_OWN_WINDOW.includes(name)));
  // A page the user handed over is worked on alone.
  const tools = [PLAN_TOOL, ...(isHandedOver || !mayUse("send_helpers") ? [] : [HELPERS_TOOL]), ...withPlanStep([...(hasTabLeft ? [LOOK_TOOL] : []), ...ownTools, ...plugins.map(({ tool }) => tool)])];
  // Their saved details may be typed into forms, which wait for a yes, but never put in an address, a search or a plugin.
  const isCarrying = (value: unknown) => carriesDetails(typeof value === "string" ? value : JSON.stringify(value) ?? "", details.list());
  const nameOf = (path: string) => inPlainPlaces(folder, path).replace(/^\/work\//, "");
  const lookUpVideo = async (id: string) => { const video = await readDetails(id, signal); links.trustVideos([video]); return video; };
  // Only the user's own words count here. The task may repeat a link from an earlier result, and that could come from any website.
  const links = createLinks({ said: `${said || task}\n${trusted}`, allowedLocal, lookUpVideo });
  /** Pages in the user's own Chrome are for their eyes. After one of those, no new address may be opened out of sight, as it could carry something away. */
  let hasSeenTheirs = false;
  /** The same goes for files in a folder of theirs that they opened. */
  let hasOpenedFolder = false;
  const readSafely: Context["readPages"] = async (urls) => {
    const unknown = hasSeenTheirs || hasOpenedFolder ? urls.filter((url) => !links.isKnown(url) && !travel.knows(url)) : [];
    if (unknown.length > 0) return `Not read, because these links didn't come from a search or from the user: ${unknown.join(" ")}`;
    return readPages(urls);
  };
  const library: Library = { links, allowedLocal, signal, readPages: readSafely, isCarrying, searched: new Map(), misses: new Map() };
  let log: readonly string[] = [];
  /** Everything it was given and has read. */
  let seen = `${task}\n${earlier}`;
  const startedAt = Date.now();
  let waitedMs = 0;
  /** Waiting for the user is not time the work took. */
  const ask: Reporter["ask"] = async (question, settled) => {
    const askedAt = Date.now();
    try { return await report.ask(question, settled); } finally {
      const waited = Date.now() - askedAt;
      waitedMs += waited;
      // Or the time in between looks like the job was stuck.
      if (waited > WORTH_TELLING_MS) step("you", `Waited ${Math.round(waited / 60_000)} min for you`);
    }
  };
  let [did, written]: [readonly Did[], readonly string[]] = [[], []];
  let form: PaperForm | null = null;
  let known: readonly string[] = details.list().filter((item) => !isContact(item)).map(writtenFact);
  let used: readonly string[] = [];
  let corrections: readonly string[] = [];
  // An earlier job may pass on text from a website.
  let isOwnWork = !isHandedOver && earlier === "";
  const step: Reporter["step"] = (kind, what, detail) => { log = [...log, what]; if (OUTSIDE.has(kind)) isOwnWork = false; report.step(kind, what, detail); };
  const lookups = createLookups(library, { step, enough: ENOUGH_LOOKUPS, most: MAX_LOOKUPS });
  let plan: Plan | null = null;
  let helpers: readonly Helper[] = [];
  let [roundsOfHelpers, checks] = [0, 0];
  let lastCheck: Check | null = null;
  const compared = createCompared();
  let refused: readonly string[] = [];
  let lastList: readonly Listed[] = [];
  let shownPages: number | null = null;
  let changes: readonly string[] = [];
  const hear = () => { const now = report.hear(); now.forEach(attaching.hear); changes = [...changes, ...now]; return now; };
  /** What this job has to answer to: its own part of the message, and whatever the user said about it later. */
  const request = () => [
    said || task,
    others.length > 0 && `Only this part of that message is this job: ${task}\nOther agents do the rest, so it is not missing here: ${others.join("; ")}`,
    changes.length > 0 && `Later the user added, and this counts more than what came before: ${changes.join(" / ")}`,
  ].filter(Boolean).join("\n");
  let [hasLeftFiles, hasOpenedTabs, isSureOfLinks, isShown] = [false, false, false, false];
  let ownFiles: ReadonlySet<string> = new Set();
  /** Files a website gave, just as they came. */
  let fromWeb: ReadonlySet<string> = new Set();
  /** Lists of files it was asked to pick the right one from. */
  let pickedFrom: ReadonlySet<string> = new Set();
  /** What was read, as it was then, and how. */
  let alreadyRead: ReadonlyMap<string, string> = new Map();
  let surface: Surface | null = null;
  /** Empty fields it was told about, so it can still leave one empty on purpose. */
  let remindedOf: ReadonlySet<string> = new Set();
  let isSentToFiles = false;
  /** A bare note is no reason to look into a folder, until the user says that something is there. */
  const isGuessing = () => !isSentToFiles && isBareNote(said || task);
  /** What went out with the user's yes. None of it can be taken back, and nobody should send it twice without noticing. */
  let sent: readonly string[] = [];
  /** A second agent opens the shop as a stranger and finds an empty cart. */
  let hasFilledCart = false;
  const shutSites = createShutSites();
  /** What it put in the fields of the page it is on, to be read back before anyone hears it is done. */
  let puts: readonly Put[] = [];
  /** Also those with the same name, such as the names of two travellers. */
  let allPuts: readonly Put[] = [];
  let putsOn = "";
  const openings = createOpenings(askByWhen(said));
  let isToldOfLost = false;
  const getSurface = async () => (surface ??= await openSurface());
  /** The user answered the last question with a change instead of a yes or a no. */
  let [isSetAside, isTheirs] = [false, false];
  /** With the `number` of a button the question comes up right next to it as well. */
  const isApproved = async (what: string, detail?: string, canSkip = false, number: number | null = null) => {
    const here = number !== null && surface?.ask ? askHere(surface, markToApprove({ number, what, detail, from: putsOn.replace("URL: ", ""), language })) : null;
    const answer = await ask({ kind: "approve", text: what, ...(detail ? { detail } : {}), ...(canSkip ? { canSkip } : {}) }, here?.said).finally(here?.leave);
    [isSetAside, isTheirs] = [answer === CHANGED, answer === THEIRS];
    if (answer !== "yes" && !isSetAside && !isTheirs) refused = [...refused, what];
    return answer === "yes";
  };
  const wasSetAside = () => { const was = isSetAside; isSetAside = false; return was; };
  const notDone = () => (wasSetAside() ? SET_ASIDE : isTheirs ? PRESSED_BY_THEM : REFUSED);
  const travel = createTravel({ said: said || task, allowedLocal, ask: async (what) => await isApproved(what) || (isSetAside ? null : false) });
  /** The last page in the user's Chrome that the job may be on. */
  let lastTheirs = "";
  const list = createOwnList({ folder, language, report: { step, ask, rows: report.rows }, signal, save: keepFile, getWindow: async () => (await getSurface()).list, before: rowsBefore });
  const listFirst = createListFirst(task, { isAble: !isHandedOver && canRunCommands, isOpen: list.isOpen, isTyped: list.isTyped });
  let ownReads = 0;
  // Only their own words open one of their folders, never the title a model gave the job.
  const tidy = createTidy({ ...places, said, report: { step, ask, show: report.show } });
  const folders = createFolders({ home: places.home, folder, ask: async (what) => (await isApproved(what) ? null : notDone()) });
  const saveCopy = createSaveCopy({ home: places.home, folder, said, isFromPhone, report: { step, ask } });
  const attaching = createAttachFile({ folder, signal, getSurface, page: () => putsOn, said: said || task, saved: details.list, step: (what) => step("file", what), ask: (what) => isApproved(what), notDone, show: showPage, remember: details.add });
  const elementNumber = (value: unknown) => { if (typeof value !== "number" || !Number.isInteger(value)) throw new Error("Give the element's number"); return value; };

  const choosing = createChoosing({ read: async () => (await getSurface()).read() });

  const keepPut = (put: Put) => { puts = withPut(puts, put); allPuts = [...allPuts, put]; };
  /** What a yes is for: the train a button belongs to, or everything that was filled in. */
  async function aboutPress(page: Surface, { part, form }: ElementFacts): Promise<string | undefined> {
    if (part) return part;
    const files = attaching.onPage();
    if (!form?.fields || (allPuts.length === 0 && !files)) return undefined;
    return [showPuts(await page.read().catch(() => ""), allPuts), files].filter(Boolean).join(", ") || undefined;
  }

  async function press(action: "click" | "enter", element: unknown, meant: unknown): Promise<string> {
    const page = await getSurface();
    const number = elementNumber(element);
    const facts = await page.facts(number);
    if (facts.type === "file") return USE_ATTACH;
    const miss = missed(number, facts.label, meant) && missed(number, `${facts.asks ?? ""} ${facts.label}`, meant);
    const notYet = miss || choosing.before(facts.label, facts.isOff);
    if (notYet) return notYet;
    const name = short(facts.label || "this button", 50);
    const rows = facts.alike?.join("\n") ?? "";
    if (rows && savesFile(facts.label) && !pickedFrom.has(rows)) {
      pickedFrom = new Set([...pickedFrom, rows]);
      return `Not pressed yet, as ${facts.alike?.length} buttons here are called “${name}”:\n${rows}\nWhich one is for exactly what the user sent or asked for, by its period, date or number? The top one is often just the newest. Press only that one now.`;
    }
    if (isPayment(action === "enter" ? { tag: "button", type: "submit", label: facts.form?.submit ?? "" } : facts)) return "Not pressed, because only the user pays. Fill in everything else first. Then call hand_over with this button, and finish once they have paid or skipped it.";
    if (signsIn(action, facts)) return await actions.hand_over({ what: inWords(language, `Check it, and press “${nameIn(action, facts)}” yourself`, `Ek baar dekh lo, aur “${nameIn(action, facts)}” khud dabao`), element, name: facts.label });
    // Rows of a list are saved one by one, so nothing about them is a mere look.
    const isLook = list.size() === 0 && (mayLeadOn(action, facts, said || task) ? await judge.leadsOn({ request: request(), button: name, standsWith: facts.part ?? "", page: putsOn })
      : isUnclear(action, facts) && await judge.onlyLooks({ button: nameIn(action, facts), about: facts.form?.about ?? "", asks: facts.form?.asks ?? [] }));
    const reason = isLook ? null : needsYes(action, facts);
    const missing = reason && list.size() === 0 ? leftOut(facts.form?.empty ?? [], details.list()).filter(({ field }) => !remindedOf.has(field)) : [];
    if (missing.length > 0) {
      remindedOf = new Set([...remindedOf, ...missing.map(({ field }) => field)]);
      return `Not pressed yet. Still empty, though the user saved what goes there: ${missing.map(({ field, label, value }) => `“${field}” (${label}: ${value})`).join(", ")}. Fill it in, then press this again.`;
    }
    const timesSent = sent.filter((earlier) => earlier === name).length;
    const withCount = (what: string) => (timesSent > 0 ? `${what} AGAIN, after it was already sent ${timesSent === 1 ? "once" : `${timesSent} times`}` : what);
    const inList = list.size() > 0 ? `, for the first of ${list.size()} rows` : "";
    const check = reason ? await page.robotCheck().catch(() => null) : null;
    if (check) return `Not pressed yet.${tellCheck(check)}`;
    if (reason && !(await isApproved(withCount(reason) + inList, await aboutPress(page, facts), false, number))) return notDone();
    if (facts.asks) step("type", `${short(facts.asks, 50)}: ${name}`);
    else step("press", action === "click" ? `Pressing “${name}”${standsFor(facts.part)}` : "Pressing Enter");
    hasFilledCart ||= fillsCart(facts.label);
    const file = action === "click" && patienceFor(facts.label) !== null ? await page.expectFile?.() : undefined;
    if (await page.press(action, number, Boolean(reason) || isLook || isSimple(action, facts))) { if (reason) sent = [...sent, name]; const isCompared = !reason && !file && !fillsCart(facts.label) && list.size() === 0; return `Done.${await fileOf(page, facts.label, file)}${isCompared ? compared(name, standsFor(facts.part)) : ""}`; }
    if (!(await isApproved(withCount(`Send this form with “${name}”`), await aboutPress(page, facts), false, number))) return notDone();
    await page.press(action, number, true);
    sent = [...sent, name];
    return `Done, with the user's yes.${await fileOf(page, facts.label, file)}`;
  }

  /** What a press saved, in words. */
  async function fileOf(page: Surface, label: string, wait: WaitForFile | undefined): Promise<string> {
    if (!wait) return "";
    const before = putsOn;
    const addressOf = async (now: Surface) => (await now.read().catch(() => before)).split("\n", 1)[0];
    const { path, told: words } = await takeSaved(label, wait, { keep: (name, data) => keepDownloaded(folder, name, data), step: (what) => step("file", short(what, 70)), signal, hasLeft: (over) => untilLeft(() => addressOf(page), before, over) });
    const earlier = [...fromWeb].filter((file) => file !== path);
    if (path) { fromWeb = new Set([...fromWeb, path]); await page.stay?.().catch(() => { /* An older extension only waits a little longer. */ }); }
    return path && earlier.length > 0 ? `${words} You took ${earlier.map((file) => `“${file}”`).join(" and ")} before. If that was the wrong one, leave it out of files.` : words;
  }

  async function save(path: string, before: string | null, after: string): Promise<string> {
    const name = short(nameOf(path), 60);
    step("file", `${before === null ? "Writing" : "Changing"} ${name}`);
    const { code, output } = await writeFile(folder, path, after, signal);
    if (code !== 0) return `Could not write it: ${output}`;
    written = [...written, nameOf(path)];
    if (before === null) ownFiles = new Set([...ownFiles, nameOf(path).replace(/^\.\//, "")]);
    const change = describeChange(name, before, after);
    // A photo that was read makes room for what is written from it.
    if (change) report.show({ change, ...(isShown ? {} : { pages: null }) });
    return "Written.";
  }

  async function show(path: string) {
    const pages = await makePreview(folder, path, signal);
    await savePages(pages);
    report.show({ pages: { count: pages.length, at: Date.now() } });
    shownPages = pages.length;
    isShown = true;
  }

  /** The user sees the page that is being read. If it can't be drawn, it can still be read. */
  async function showPage(path: string) {
    if (!canPreview(path)) return;
    try {
      const pages = await makePreview(folder, path, signal);
      await savePages(pages);
      report.show({ pages: { count: pages.length, at: Date.now() } });
    } catch (cause) { console.warn("The document could not be shown:", (cause as Error).message); }
  }
  const onSending = (pages: number) => step("file", `Sarvam is looking at ${pages === 1 ? "the page" : `${pages} pages`}`);

  /** Plugins work outside the sandbox with the user's accounts, so whatever isn't marked as only reading needs a yes. */
  async function usePlugin({ plugin, label, isReadOnly, call }: PluginTool, args: Record<string, unknown>): Promise<string> {
    const what = `${plugin}: ${label}`;
    if ((!isReadOnly || isCarrying(args)) && !(await isApproved(`Use ${what}`, short(JSON.stringify(args, null, 2), 2000)))) return notDone();
    step("plugin", what, short(JSON.stringify(args), 300));
    return call(args, signal);
  }

  const actions: Record<string, (args: Record<string, unknown>) => Promise<string>> = {
    ...lookups.actions,
    async plan(args) {
      const made = readPlan(args);
      if (!made) return "Give the steps as a list of short texts.";
      plan = made;
      report.crew({ plan });
      return "Noted. Now do it, and give plan_step with every tool.";
    },
    async send_helpers(args) {
      if (roundsOfHelpers >= MAX_ROUNDS_OF_HELPERS) return "No more helpers for this job. Use what they found, and look up the rest yourself.";
      const briefs = readBriefs(args);
      if (typeof briefs === "string") return briefs;
      roundsOfHelpers += 1;
      isOwnWork = false;
      const before = helpers;
      step("crew", `Sending ${briefs.length} helpers: ${new Intl.ListFormat("en").format(briefs.map(({ name }) => name))}`);
      const back = await sendHelpers(briefs, { library, said: request(), think, onTokens: report.used, show: (now) => { helpers = [...before, ...now]; report.crew({ helpers }); } });
      lookups.leaveToHelpers();
      return tellLead(back);
    },
    async open_url({ url }) {
      if (!isPublicUrl(words(url), allowedLocal)) return "Not allowed. Only public websites can be opened.";
      if (isCarrying(url)) return KEEP_PRIVATE;
      if (isSearchEngine(words(url))) return NOT_AN_ENGINE;
      if (isWebFile(words(url))) return "That is a file and not a page, so there is nothing to see or press in the window. read_pages tells what it says, and save_from_web keeps it in the work folder.";
      if (!travel.knows(words(url)) && lookups.isHopeless(words(url))) return tellHopeless(words(url));
      const again = openings.refuse(words(url), surface ? putsOn.replace("URL: ", "") : "", links.isKnown(words(url)));
      if (again) return again;
      step("web", `Opening ${siteOf(words(url))}`);
      const site = siteOf(words(url));
      if (shutSites.isShut(site)) return tellShut(site);
      const page = await getSurface();
      if (page.isTheirs && !(await travel.mayBeOn(words(url)))) return notDone();
      await page.open(words(url)).catch((cause) => { shutSites.didNotOpen(site); throw cause; });
      shutSites.opened(site);
      // In their Chrome a job only gets to websites that were approved, so this page is no surprise to them.
      if (page.isTheirs) links.trust(words(url));
      return page.isTheirs && !hasSeenTheirs ? "Opened in a tab of the user's own Chrome, where they are signed in already. Don't sign out, and change nothing there that the job doesn't need." : lookups.glance("Opened.");
    },
    click: ({ element, name }) => press("click", element, name),
    press_enter: ({ element, name }) => press("enter", element, name),
    async type_text({ element, name, text: value }) {
      const page = await getSurface();
      const facts = await page.facts(elementNumber(element));
      const miss = missed(elementNumber(element), facts.label, name);
      if (miss) return miss;
      if (isPrivateField(facts)) return "This field is private. Use hand_over so the user can fill it in.";
      const notYet = listFirst.beforeTyping() || choosing.before(facts.label);
      if (notYet) return notYet;
      step("type", `${short(facts.label || "Field", 40)}: ${short(words(value), 40)}`);
      await page.fill(elementNumber(element), words(value));
      if (!facts.form?.isSearch) keepPut({ label: facts.label, value: words(value) });
      return facts.suggests ? choosing.typed(facts.label) : "Typed.";
    },
    async choose({ element, name, option }) {
      const page = await getSurface();
      const { label: ownLabel, asks } = await page.facts(elementNumber(element));
      const label = asks ?? ownLabel;
      const miss = missed(elementNumber(element), label, name) && missed(elementNumber(element), ownLabel, name);
      if (miss) return miss;
      const notYet = listFirst.beforeTyping() || choosing.before(ownLabel);
      if (notYet) return notYet;
      step("type", `${short(label || "Option", 40)}: ${short(words(option), 40)}`);
      await page.choose(elementNumber(element), words(option));
      keepPut({ label, value: words(option) });
      return "Chosen.";
    },
    fill_fields: createFillIn({ facts: async (at) => (await getSurface()).facts(at), type: (args) => actions.type_text(args), choose: (args) => actions.choose(args), tick: ({ element, name }) => press("click", element, name) }),
    attach_file: attaching.attach,
    open_list: ({ path, skip }) => list.begin(words(path), Math.max(0, Math.trunc(Number(skip)) || 0)),
    type_the_rest: () => list.typeRest(),
    look_in_folder: async (args) => (isGuessing() ? ASK_INSTEAD : tidy.look(args)),
    sort_folder: tidy.sort,
    put_back: tidy.putBack,
    async save_from_web({ url }) {
      const address = words(url);
      if (!isPublicUrl(address, allowedLocal)) return "Not allowed. Only files on public websites can be saved.";
      if (isCarrying(address)) return KEEP_PRIVATE;
      if ((hasSeenTheirs || hasOpenedFolder) && !links.isKnown(address) && !travel.knows(address)) return "Not saved, because this link didn't come from a search or from the user.";
      step("file", `Saving a file from ${siteOf(address)}`);
      return `Saved in the work folder as ${await keepWebFile(address, signal)}. If the user should have it, name it in files when you finish.`;
    },
    async open_folder({ folder: wanted, to }) {
      if (isGuessing()) return ASK_INSTEAD;
      const told = await folders.open(words(wanted), to === "change");
      hasOpenedFolder ||= folders.list().length > 0;
      return told;
    },
    save_copy: ({ path, folder: place }) => saveCopy(nameOf(words(path)), place),
    async look_at_page() {
      await getSurface();
      step("web", "Going on where the last job stopped");
      return "Nothing was changed.";
    },
    async scroll_down({ to }) {
      const wanted = short(words(to).trim(), 60);
      step("web", wanted ? `Looking for “${wanted}”` : "Reading further down");
      return tellScrolled(wanted, await (await getSurface()).scroll(wanted));
    },
    async run_command({ command, purpose }) {
      const line = words(command);
      if (isOnlyWaiting(line)) return surface ? `The page after a moment:\n${await readHere(surface)}` : "Nothing was run, as this does nothing.";
      const refusal = listFirst.beforeReading(line);
      if (refusal) return refusal;
      const isDeleting = deletesFiles(line) && !isOwnCleanup(inPlainPlaces(folder, line), ownFiles);
      if (isDeleting && !hasLeftFiles) {
        // Nearly always this is only tidying up, which is no reason to disturb the user.
        hasLeftFiles = true;
        return "Not run, because it deletes files. Leave every file where it is, also your own previews and scripts, and run it again without deleting anything. Only if the user asked for something to be deleted, run it as it is, and they will be asked.";
      }
      if (isDeleting && !(await isApproved(describeDelete(inPlainPlaces(folder, line)), line, true))) return notDone();
      step("command", short(words(purpose).trim() || "Running a command", 60), short(line, 1000));
      let shownAt = 0;
      const onOutput = (soFar: string) => {
        if (Date.now() - shownAt < SHOW_OUTPUT_EVERY_MS) return;
        shownAt = Date.now();
        report.show({ output: lastLines(soFar) });
      };
      const moreTime = async (now: StillRunning) => {
        const isWorthIt = await judge.commandDeservesMore({ purpose: words(purpose), command: short(line, 600), ...describeRunning(now) }, signal) === "more";
        if (isWorthIt) step("command", `Giving it more time: ${short(words(purpose).trim() || "the command", 50)}`);
        return isWorthIt;
      };
      const { code, output, timedOut } = await run(folder, line, { signal, onOutput, moreTime, shared: await folders.shared() });
      const checks = readChecks(output);
      did = [...did, { purpose: words(purpose), command: line, isOk: code === 0 && !timedOut, output: output.slice(-MAX_OUTPUT) }];
      report.show({ output: lastLines(output), ...(checks ? { checks } : {}) });
      return `${timedOut ? "Stopped: it took too long" : `Exit code ${code}`}\n${output.slice(-MAX_OUTPUT)}`;
    },
    async edit_file({ path, find, replace }) {
      const before = await readText(folder, words(path), signal);
      if (before === null) return "There is no such file.";
      const parts = words(find) ? before.split(words(find)) : [];
      if (parts.length !== 2) return parts.length > 2 ? "That text appears more than once. Give more of the text around it." : "That text isn't in the file. Read the file again.";
      return save(words(path), before, parts.join(words(replace)));
    },
    async write_file({ path, content }) {
      return save(words(path), await readText(folder, words(path), signal).catch(() => ""), words(content));
    },
    async transcribe({ path }) {
      step("file", `Listening to ${short(nameOf(words(path)), 50)}`);
      const onProgress = (done: number, all: number) => report.show({ output: `Heard ${done} of ${all} parts` });
      const { file, text: said } = await writeTranscript(folder, words(path), { signal, onProgress });
      report.show({ output: lastLines(said) });
      return `Saved as ${file}:\n${said}`;
    },
    async read_document({ path, language: script, writing, is_every_page: isEveryPage }) {
      if (form && nameOf(words(path)) === nameOf(form.path)) return "You read that form already, and reading it again gives the same. Go on with fill_form.";
      const refusal = listFirst.beforeReading(words(path));
      if (refusal) return refusal;
      // Pieces it cut out of a photo itself. The user's own files are named in what they said or in the job.
      const isOwnPicture = IS_PICTURE.test(words(path)) && ![said, task].some((text) => text.includes(nameOf(words(path))));
      if (isOwnPicture && (ownReads += 1) > MOST_OWN_READS) return READ_ENOUGH;
      const changedAt = await stat(join(folder, words(path).replace(/^\/work\//, ""))).then(({ mtimeMs }) => mtimeMs, () => Date.now());
      const how = JSON.stringify([words(path), changedAt, words(script), writing, isEveryPage === true]);
      const before = alreadyRead.get(how);
      if (before) return `You read this a moment ago, and it hasn't changed. ${before}`;
      const name = short(nameOf(words(path)), 50);
      step("file", `Reading ${name}`);
      await showPage(words(path));
      const { file, text: read, sent } = await readDocument(folder, words(path), {
        signal, script: SCRIPTS[words(script)] ?? SCRIPTS.English, writing: WRITING.find((kind) => kind === writing) ?? ("printed" satisfies Writing), isEveryPage: isEveryPage === true,
        onSending,
      });
      const told = `Saved as ${file}. ${sent > 0 ? "Read from a picture, so unclear words may be guesses." : "This is the file's own text, so nothing had to be guessed."}\n${read}`;
      alreadyRead = new Map([...alreadyRead, [how, told]]);
      return told;
    },
    async read_form({ path, language: script, turn }) {
      step("file", `Reading the form ${short(nameOf(words(path)), 50)}`);
      await showPage(words(path));
      form = await openForm(folder, words(path), { signal, script: SCRIPTS[words(script)] ?? SCRIPTS.English, turn: Number(turn) || 0, onSending });
      return form.places.length > 0 ? tellForm(form) : `No empty places were found on it, so it can't be filled in this way. Write the answers in a document instead, in the order of the form, for the user to copy.\n\n${form.text}`;
    },
    async fill_form({ answers }) {
      if (!form) return "Call read_form first.";
      const given = readAnswers(answers);
      if (!given) return "Give answers as a list of objects with place, question and answer.";
      step("file", given.length === 1 ? "Writing 1 answer on the form" : `Writing ${given.length} answers on the form`);
      const result = await fillForm(folder, form, given, signal);
      form = result.form;
      if (form.file) await show(form.file);
      return tellFilled(result);
    },
    async read_video({ url }) {
      const id = videoId(words(url));
      if (!id) return "Give the link of one YouTube video.";
      isOwnWork = false;
      step("file", "Reading everything said in the video");
      const onProgress = (done: number, all: number) => report.show({ output: `Heard ${done} of ${all} parts` });
      const { file, text: said } = await readVideo(folder, id, { signal, onProgress });
      return `Saved as ${file}:\n${said}`;
    },
    async open_tabs({ tabs }) {
      if (isCarrying(tabs)) return KEEP_PRIVATE;
      const { list, unsure } = await links.read(tabs);
      if (unsure.length > 0 && !isSureOfLinks) {
        // The agent gets one chance to use real links, so the user isn't asked about ones it made up.
        isSureOfLinks = true;
        return `Nothing was opened, because these links didn't come from a search or from the user: ${unsure.join(" ")}\nSearch for the exact pages (kind products has shop links) and call open_tabs with those. Only if the user truly needs these ones, call it again as it is, and they will be asked.`;
      }
      // It works on some of these websites already, so a page there is nothing new.
      const needsAnswer = isHandedOver ? list.map(({ url }) => url) : unsure.filter((url) => !travel.knows(url));
      if (needsAnswer.length > 0 && !(await isApproved(`Open ${needsAnswer.length === 1 ? "this page" : `these ${needsAnswer.length} pages`} in your browser`, needsAnswer.join("\n")))) return notDone();
      report.list(list);
      lastList = list;
      if (hasOpenedTabs) return "The list is changed. The tabs were open already, so nothing was opened again.";
      step("web", list.length === 1 ? `Opening ${short(list[0].title, 50)} for you` : `Opening ${list.length} tabs for you, in order`, list.map(({ title }) => title).join(", "));
      hasOpenedTabs = await openTabs(list.map(({ url }) => url));
      return hasOpenedTabs ? "They are open in the user's browser, in this order." : "The user is busy with their own work, so nothing was opened. The list is on the board, and one press there opens it. Say that at the end.";
    },
    async show_file({ path }) {
      if (OWN_PLACES.test(words(path))) return "That is one of your own helper files, and you can't see pictures. Show the finished file itself instead.";
      step("file", `Showing ${short(nameOf(words(path)), 50)}`);
      await show(words(path));
      return `The user sees it now${shownPages ? `, ${shownPages === MAX_PAGES ? `the first ${MAX_PAGES} pages` : shownPages === 1 ? "1 page" : `${shownPages} pages`}` : ""}. You can't see pictures yourself, so don't render any to check the look.`;
    },
    async use_skill({ name }) {
      const skill = skills.find((item) => item.name === name);
      if (!skill) return "There is no such skill.";
      used = [...used, skill.name];
      const topic = skill.name.replace(/-/g, " ");
      step("skill", skill.isLearned ? `Using what worked last time: ${topic}` : `Using what it knows about ${topic}`);
      return skill.body;
    },
    async my_details() {
      const list = details.list();
      if (list.length === 0) return "Nothing is saved yet. Ask the user for what you need, everything in one question. Their answer is remembered.";
      step("file", "Looking up your saved details");
      const lines = list.map(writtenFact);
      known = [...new Set([...known, ...lines])];
      return lines.join("\n");
    },
    async ask_user({ question, element, name, choices }) {
      // An answer would be kept with the job, where a secret doesn't belong.
      if (isPrivateField({ type: "text", label: words(question) })) return "Not asked: never ask for passwords, card, account or ID numbers. The user fills those in themselves. Ask only for the rest, or go on without it.";
      const before = askedBefore(words(question), details.list()).filter(({ label }) => !remindedOf.has(label));
      if (before.length > 0) {
        remindedOf = new Set([...remindedOf, ...before.map(({ label }) => label)]);
        return `Not asked, because they told you before:\n${before.map(writtenFact).join("\n")}\nUse that. If you still need something else, ask only for the rest.`;
      }
      const refused = askedBefore(words(question), details.skipped()).filter(({ label }) => !remindedOf.has(label));
      if (refused.length > 0) {
        remindedOf = new Set([...remindedOf, ...refused.map(({ label }) => label)]);
        return `Not asked, because they didn't know or didn't want to say this before: ${refused.map(({ label }) => label).join(", ")}. Do without it. If you still need something else, ask only for that.`;
      }
      const here = surface?.ask ? askHere(surface, markToAsk({ number: await fieldOf(surface, element, name), question: words(question), choices: choicesOf(choices), language })) : null;
      const answer = await ask({ kind: "question", text: [words(question), ...choicesOf(choices).map((choice, at) => `${at + 1}. ${choice}`)].join("\n") }, here?.said).finally(here?.leave);
      isSentToFiles ||= speaksOfFiles(answer);
      attaching.hear(answer);
      known = [...known, `Asked “${words(question)}”, they answered: ${answer}`];
      // Remembering goes on by itself, so the job doesn't wait for it.
      void onAnswer?.(words(question), answer).then((kept) => { if (kept.length > 0) step("file", `Remembered for next time: ${kept.map(({ label }) => label).join(", ")}`); }, (cause: Error) => console.warn("An answer was not remembered:", cause.message));
      return `The user answered: ${answer}`;
    },
    async hand_over({ what, element, name }) {
      const page = await getSurface();
      const { number, isToSignIn } = await placeOf(page, element, name);
      const mark = markFor({ number, what: words(what), language });
      await page.handOver(true);
      const isCircled = await page.circle(mark).catch(() => null) === "open";
      const detail = isCircled ? { detail: inWords(language, "It’s circled on the page.", "Page par us jagah gola bana hai.") } : {};
      const stay = stayWith(page, isCircled ? markAfter(mark, language) : mark, undefined, isToSignIn);
      const answer = await ask({ kind: "takeover", text: words(what), ...detail }, stay.passed).finally(stay.leave);
      await page.handOver(false);
      // Whatever they changed themselves is right.
      puts = allPuts = [];
      return answer === "yes" ? "The user says it is done. Look at the page now, and go on where it stopped." : answer === CHANGED ? SET_ASIDE : REFUSED;
    },
  };

  const patience = createPatience({
    decide: (facts) => judge.deservesMore(facts, signal), usual: MAX_STEPS, tell: (what) => step("crew", what),
    askUser: async () => await isApproved(inWords(language, "This is taking longer than usual. Keep going", "Isme zyada time lag raha hai. Chalta rahun")) || wasSetAside(),
    about: () => ({ asked: request(), plan, workedMs: Date.now() - startedAt - waitedMs }),
  });

  async function perform(move: Move): Promise<string> {
    const [from, waited, told] = [Date.now(), waitedMs, log.length];
    const outcome = await doMove(move);
    const target = [move.args.url, move.args.query, move.args.path].find((value) => typeof value === "string" && value);
    patience.note({
      what: [log.length > told ? log.at(-1) : move.name.replaceAll("_", " "), target && `(${target})`].filter(Boolean).join(" "),
      where: NEEDS_SANDBOX.includes(move.name) && move.name !== "save_from_web" ? "commands" : "websites", ms: Date.now() - from - (waitedMs - waited), outcome,
    });
    seen = `${seen}\n${outcome}`;
    return outcome;
  }
  async function doMove({ name, args: { plan_step: planStep, ...args } }: Move): Promise<string> {
    if (plan) {
      const moved = movedTo(plan, planStep);
      if (moved !== plan) { plan = moved; report.crew({ plan }); }
    }
    const plugin = plugins.find(({ tool }) => tool.function.name === name);
    const usesPage = !plugin && !["search", "find_videos", "read_pages", "plan", "send_helpers", "open_tabs", "use_skill", "my_details", "ask_user", ...NEEDS_SANDBOX].includes(name);
    let outcome: string;
    try {
      openings.did(name);
      outcome = plugin ? await usePlugin(plugin, args) : await (mayUse(name) ? actions[name] ?? (async () => "There is no such tool.") : async () => NOT_HERE)(args);
    } catch (cause) {
      signal.throwIfAborted();
      outcome = `That failed: ${(cause instanceof Error ? cause.message : String(cause)).split("\n")[0]}`;
    }
    if (!usesPage || !surface) return outcome;
    await setTimeout(SETTLE_MS);
    // Every page stays in the conversation. When older pages were dropped, it kept going back to look again.
    const page = await readHere(surface);
    // What was sent or left behind on another page is not there to be read back.
    const address = page.split("\n", 1)[0];
    if (address !== putsOn && putsOn) puts = allPuts = [];
    putsOn = address;
    return `${outcome}\nThe page now:\n${page}`;
  }

  /** The page as it is now, with a word about a CAPTCHA on it. In the user's Chrome it never tells of a website the job may not be on. */
  async function readHere(page: Surface): Promise<string> {
    const read = async () => { const text = await page.read().catch(() => null); return { text: text ?? "(It could not be read. Try again.)", address: text === null ? "" : text.split("\n", 1)[0].replace("URL: ", "") }; };
    const now = await read();
    const check = tellCheck(await page.robotCheck().catch(() => null));
    if (!page.isTheirs || !now.address) return now.text + check;
    if (await travel.mayBeOn(now.address)) {
      hasSeenTheirs = true;
      lastTheirs = now.address;
      return now.text + check;
    }
    if (!lastTheirs) return "(This job may not be on that website. Finish, or go on without it.)";
    await page.open(lastTheirs).catch(() => { /* What is there now is told below. */ });
    return `(That led to a website this job may not be on, so it went back.)\n${travel.knows((await read()).address) ? (await read()).text : ""}`;
  }

  /** A tab the user handed over is part of the task, so the agent sees it before anything else. */
  async function firstLook(): Promise<string> {
    if (!isHandedOver) return "";
    const page = await getSurface();
    return `\n\nThe user is looking at this page and means it when they say "this" or "yahan". Work here. Only this website can be opened. If they want a whole list with many rows typed in here, don't do it row by row: finish at once with is_done false and tell them to press "Type a whole list here" in the side panel, where they show one row and the rest is typed for them.\n${await page.read()}`;
  }

  /** Rows that went in were handed in, so only what is left of them is open. */
  const stepAfterRows = (step: Result["yourStep"]) => (step?.kind === "hand_in" && list.isTyped() ? { ...step, kind: "rest" as const } : step);
  const readResult = (args: Record<string, unknown>): Result => ({
    isDone: args.is_done === true, summary: told(args.summary), details: told(args.details), yourStep: stepAfterRows(readYourStep(args)),
    files: Array.isArray(args.files) ? args.files.filter((file) => typeof file === "string").map((file) => nameOf(file)) : [],
  });
  const ownList = () => lastList.map(({ title, url }) => `${title}: ${url}`);

  /** A file from an earlier job was checked then, and one that a website gave is not our work. Handing it over doesn't change it. */
  const hasNewFile = async (files: readonly string[], fetched: readonly string[]) => (await Promise.all(files.filter((file) => !fromWeb.has(file) && !fetched.includes(file)).map((file) => stat(join(folder, file)).then(({ mtimeMs }) => mtimeMs >= startedAt, () => true)))).some(Boolean);
  /** A typed list was checked row by row, and moved files were counted. A file straight from a website shows by itself that it was found. Only work somebody else can look at is worth the wait: files, or a job big enough to need a plan. What was only sent, or put in a cart, can't be seen from outside. */
  const isWorthChecking = ({ isDone }: Result, hasNew: boolean, hasFetched: boolean) => isDone && !isHandedOver && !list.isTyped() && !tidy.isDone() && canRunCommands && checks < checksAtMost(MAX_CHECKS) && (hasNew || (plan !== null && sent.length === 0 && !hasFilledCart && fromWeb.size === 0 && !hasFetched));
  /** Reads the page again and compares it with what was typed. A second agent can't do that, as it would open the form anew and find it empty. */
  async function readPageBack(): Promise<{ isRead: boolean; fixes: string | null }> {
    if (!surface || puts.length === 0 || sent.length > 0) return { isRead: false, fixes: null };
    const { held, lost } = readBack(await surface.read().catch(() => ""), puts);
    if (held.length + lost.length === 0) return { isRead: false, fixes: null };
    if (lost.length > 0 && !isToldOfLost) { isToldOfLost = true; return { isRead: true, fixes: tellLost(lost) }; }
    step("crew", "Reading the page back");
    lastCheck = { state: lost.length > 0 ? "open" : "passed", isReadBack: true, round: 1, doing: "", fixes: [], points: [
      ...lost.map(({ label, value, now }) => ({ what: label, isMet: false, proof: `Typed “${value}”, the page has “${now}”` })),
      ...held.map(({ label, value }) => ({ what: label, isMet: true, proof: value })),
    ] };
    report.crew({ check: lastCheck });
    return { isRead: true, fixes: null };
  }

  /** Has the result looked at by a second agent. Text means there is something to put right first. */
  async function check(result: Result): Promise<string | null> {
    checks += 1;
    const round = checks;
    const before = lastCheck;
    const show = (part: Partial<Check>) => { lastCheck = { state: "checking", round, doing: "Reading what you asked for", points: before?.points ?? [], fixes: [], ...lastCheck, isReadBack: false, ...part }; report.crew({ check: lastCheck }); };
    step("crew", round === 1 ? "Having the work checked" : "Having it checked again");
    show({ state: "checking", round, doing: round === 1 ? "Reading what you asked for" : "Looking at what was put right" });
    const found = await checkWork({
      said: request(), task, plan, summary: result.summary, details: result.details, files: result.files, opened: ownList(), pages: shownPages, done: log, helpers, refused, sent, known,
      earlier: before?.points.map(({ what }) => what) ?? [], ways: ways.map((way) => way.text),
    }, { folder, workPlace: workPath(folder), shared: await folders.shared().catch(() => []), language, library, onDoing: (doing) => show({ doing }), onTokens: report.used, think })
      .catch((cause: Error) => { signal.throwIfAborted(); console.warn("The work could not be checked:", cause.message); return null; });
    if (!found) { lastCheck = null; report.crew({ check: null }); return null; }
    const isPassed = found.fixes.length === 0;
    show({ state: isPassed ? "passed" : "open", doing: "", ...found });
    corrections = [...corrections, ...found.fixes];
    return isPassed || checks >= MAX_CHECKS ? null : tellFixes(found.fixes);
  }

  /** Only work with the user's own files that a second agent found right is worth learning from. */
  async function passOnLesson({ files }: Result) {
    // Forms have instructions of their own, and one form says nothing about the next.
    if (!onLesson || form || !isOwnWork || files.length === 0 || did.length === 0 || lastCheck?.state !== "passed") return;
    const names = [...new Set([...written, ...did.flatMap(({ command }) => command.match(OWN_SCRIPT) ?? [])].filter((path) => path.startsWith(".scripts/")))];
    const scripts = await Promise.all(names.slice(-MAX_SCRIPTS).map(async (path) => ({ name: path.replace(".scripts/", ""), content: await readText(folder, path, signal) ?? "" })));
    onLesson({
      request: request(), plan: plan?.steps.map(({ text }) => text) ?? [], doneWhen: plan?.doneWhen ?? [], did, used, scripts: scripts.filter(({ content }) => isKeepable(content)),
      corrections: [...corrections, ...changes.map((change) => `The user said: ${change}`)], seconds: Math.round((Date.now() - startedAt - waitedMs) / 1000),
    });
  }

  let [isToldOfStep, isToldOfBlanks, isToldToPick, isToldToAsk] = [false, false, false, false];
  async function close({ args }: Move, isLast: boolean): Promise<Closed<Result>> {
    const named = readResult(args);
    const { files, fetched } = await sortHanded(folder, named.files);
    const result = { ...named, files };
    if (!isLast) {
      if (isOnlyAQuestion(result) && !isToldToAsk && refused.length === 0) { isToldToAsk = true; return { again: ASK_FIRST }; }
      if (result.isDone && !isToldToPick && files.length > 1 && fetched.length > 0) {
        isToldToPick = true;
        // The picture on the phone has to be of the file that is left.
        isShown = false;
        return { again: tellPick(files) };
      }
      if (result.isDone && !result.yourStep && readKind(args.still_to_do) && !isToldOfStep) {
        isToldOfStep = true;
        return { again: `Not finished yet: still_to_do is ${words(args.still_to_do)}, but your_step is empty. Finish again and say in your_step what the user has to do. If nothing is left for them, use nothing.` };
      }
      const blanks = result.isDone && !form && !isToldOfBlanks ? [...findBlanks(`${result.summary}\n${result.details}`), ...canRunCommands ? await blanksIn(folder, result.files, signal) : []] : [];
      if (blanks.length > 0) { isToldOfBlanks = true; step("crew", "Filling in what was left open"); return { again: tellBlanks([...new Set(blanks)], details.list().map(writtenFact)) }; }
      const back = result.isDone ? await readPageBack() : { isRead: false, fixes: null };
      if (back.fixes) return { again: back.fixes };
      const hasNew = await hasNewFile(result.files, fetched);
      const isDue = isWorthChecking(result, hasNew, fetched.length > 0) && (!back.isRead || result.files.length > 0);
      const isFine = isDue && !hasNew && checks === 0 && await isPlainlyRight({ request: request(), summary: result.summary, details: result.details, seen }, judge.answersAll);
      const fixes = isDue && !isFine ? await check(result) : null;
      if (fixes) return { again: fixes };
      // Whatever the user said in the last moments still counts.
      const late = hear();
      if (late.length > 0) return { again: heardNow(late) };
    }
    const lastDocument = result.files.findLast(canPreview);
    if (!isShown && lastDocument && canRunCommands) await show(lastDocument).catch((cause) => console.warn("The result could not be shown:", cause.message));
    if (plan && result.isDone) report.crew({ plan: allDone(plan) });
    if (result.isDone) await passOnLesson(result).catch((cause: Error) => console.warn("Nothing was learned from this job:", cause.message));
    return { done: result };
  }

  /** Puts what the agent is writing on the board, but not more often than anyone can read. */
  let drawnAt = 0;
  const onDraft = (draft: string | null) => {
    if (draft && Date.now() - drawnAt < SHOW_OUTPUT_EVERY_MS) return;
    drawnAt = Date.now();
    report.show({ draft: draft && lastLines(draft) });
  };

  try {
    const needed = surelyNeeded(skills, task);
    const letters = language === "English" || language === "Hinglish" ? "" : ", in the same letters the user wrote in";
    const result = await takeTurns<Result>({
      messages: [{ role: "system", content: instructions(skills, workPath(folder)) + visitRules() }, { role: "user", content: `Task: ${task}${earlier}${hasTabLeft ? TAB_LEFT : ""}${tellMemory(details.list(), details.skipped())}${tellWays(ways)}${tellWriting(writing)}${listFirst.hint}\n\nWrite everything the user reads in ${language}${letters}: the plan, summary, details, your_step, reasons and documents. Only a letter or form for someone else follows its own rules.${needed ? `\n\nThis is what your skill ${needed.name} says. You have it now, so follow it:\n${await actions.use_skill({ name: needed.name })}` : ""}${await firstLook()}` }],
      tools, signal, perform, closing: "finish", close, onDraft, onTokens: report.used, hear, think,
      maxSteps: MAX_STEPS, maxTokens: MAX_TOKENS, firstLook: FIRST_LOOK, mayGoOn: patience.mayGoOn,
    });
    return result ?? { isDone: false, summary: inWords(language, "It took too many steps, so this isn’t finished.", "Bahut steps ho gaye, par kaam poora nahi hua."), details: "", files: [] };
  } finally {
    // Windows stay open after a finished task so the user can look, except when it was stopped.
    await list.stop();
    await (surface as Surface | null)?.release(signal.aborted).catch(() => { /* It was closed already. */ });
  }
}
