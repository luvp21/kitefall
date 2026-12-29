import { tellList } from "./lists.ts";
import { randomBytes } from "node:crypto";
import { basename } from "node:path";
import { withFiles } from "./attached.ts";
import { isAboutPhoto, isSomethingElse, meaningOf } from "./decide.ts";
import { needsUser } from "./checkin.ts";
import { tellKeyTrouble } from "./key.ts";
import { type Language, inWords, languageOf } from "./language.ts";
import { isReady, readyWords, stepLine } from "./left-to.ts";
import { type Choices, type Extras, type Incoming, type Line, PAGE } from "./line.ts";
import { createApp } from "./phone-app/app.ts";
import { LEAVE, type Message, SEE, type Waiting, askWhat, createPhotoFirst, isBare, photoChoices, saysLeave, together } from "./photo-first.ts";
import type { Office } from "./phone-app/office.ts";
import type { Ring } from "./ring.ts";
import { writtenQuestion } from "./ring-words.ts";
import type { Given, Kept } from "./server.ts";
import { writtenCut } from "./sky.ts";
import { type Source, type Task, type Tasks, isFromPhone, isOver } from "./tasks.ts";
import type { Question } from "./worker.ts";
import { isAway as isOnServer } from "./visit.ts";
import { closingWords, hasWaited } from "./waited.ts";
import { longWords } from "./youtube.ts";

/** After a look for messages that failed. */
const TRY_AGAIN_MS = 2500;
/** A question from a job started on the laptop follows the user to the phone after this long. */
const FOLLOWS_AFTER_MS = 2 * 60_000;
const MAX_PICTURES = 2;
const MAX_DOCUMENTS = 5;
const SECOND = 1000;
const WORDS_THAT_TELL = 3;
const LONGEST_ANSWER = 60;

const YES = new Set(["sure", "yes please", "yeah", "go ahead", "do it", "haan", "haa", "han", "ha", "haan ji", "ji haan", "ji", "yes", "yep", "haan kar do", "haan bhej do", "kar do", "हाँ", "हां", "हाँ जी", "हां जी", "जी हाँ", "जी हां", "जी", "हाँ कर दो", "हां कर दो", "कर दो", "ho gaya", "हो गया", "👍"]);
const NO = new Set(["no thanks", "don t", "dont", "don t do it", "skip it", "nahi", "nahin", "nai", "na", "no", "nope", "mat karo", "nahi mat karo", "rehne do", "नहीं", "नही", "ना", "मत करो", "नहीं मत करो", "रहने दो", "👎"]);
const STATUS = new Set(["status", "update", "any update", "how is it going", "what s going on", "what s happening", "kya hua", "kya chal raha hai", "kitna hua", "क्या हुआ", "क्या चल रहा है", "कितना हुआ", "स्टेटस"]);
/** "What's left today?" asks for the list, and is no work of its own. */
const LEFT = /^((so )?(what s|whats|what is|is anything|anything) (still )?(left|pending)( (for )?(me|today|now|to do))*|(aaj )?(ab )?(kya kya|kya) (baaki|baki|bacha|pending) hai|(आज )?क्या (बाकी|बाक़ी|बचा) है)$/u;
const CANCEL = new Set(["cancel", "stop", "stop all", "stop everything", "cancel all", "cancel karo", "sab roko", "ruk jao", "रुक जाओ", "सब रोको", "कैंसल"]);
const MORE = new Set(["more", "tell me more", "show more", "details", "more details", "aur", "aur batao", "poora batao", "pura batao", "detail mein batao", "और", "और बताओ", "पूरा बताओ"]);

const plain = (text: string) => text.toLowerCase().replace(/[.,!?।"'’]/gu, " ").replace(/\s+/g, " ").trim();
/** Only a message that is nothing but a yes is a yes. */
export function readAnswer(text: string): "yes" | "no" | null {
  if (YES.has(plain(text))) return "yes";
  return NO.has(plain(text)) ? "no" : null;
}

const howToAnswer: Record<Question["kind"], (language: Language) => string> = {
  approve: (language) => inWords(language, "Reply *yes* or *no*.", "Reply *haan* ya *nahi*."),
  question: (language) => inWords(language, "Just write your answer here.", "Yahin jawab likh do."),
  takeover: (language) => inWords(language, "This one you have to do yourself on the laptop. Send *yes* when it’s done, or *no* to skip it.", "Ye laptop pe tumhe khud karna hoga. Ho jaaye toh *haan* bhejo, chhodna ho toh *nahi*."),
};
const askText = ({ title, note }: Task, { kind, text, detail }: Question) => `✋ *${title}*\n${kind === "approve" ? `${text}?` : text}${detail ? `\n\n${detail}` : ""}\n\n${howToAnswer[kind](note.language)}`;
/** In a chat without a page of its own, a long answer hides its one important line. The rest comes when they ask. */
const MOST_DETAILS = 220;
const resultText = (task: Task, { isShort, sendsFiles }: { isShort: boolean; sendsFiles: boolean }) => {
  const { title, status, result, list, note } = task;
  const ready = isReady(task) ? inWords(note.language, readyWords(task).long, readyWords(task).hinglish) : null;
  const details = result?.details ?? "";
  const isHeld = isShort && details.length > MOST_DETAILS;
  const pages = list?.length && (isHeld || !details.includes(list[0].url)) ? `\n\n${list.map((page, index) => `${index + 1}. ${page.title}${page.seconds ? ` (${longWords(page.seconds)})` : ""}\n${page.url}`).join("\n")}` : "";
  const files = result?.files.length && (!sendsFiles || result.files.length > MAX_DOCUMENTS) ? `\n\nFiles: ${result.files.join(", ")}` : "";
  const step = result?.yourStep ? `\n\n👉 *${inWords(note.language, `Your ${result.yourStep.minutes} min`, `Bas tumhare ${result.yourStep.minutes} minute`)}:* ${result.yourStep.text}` : "";
  return `${ready ? "👉" : status === "done" ? "✅" : "⚠️"} *${title}*${ready ? `\n_${ready}_` : ""}\n${result?.summary ?? ""}${details && !isHeld ? `\n\n${details}` : ""}${pages}${files}${step}${isHeld ? `\n\n${inWords(note.language, "Send *more* for the details.", "Poori baat ke liye *more* bhejo.")}` : ""}`;
};
const STATUS_WORDS: Record<Task["status"], readonly [english: string, hinglish: string]> = {
  queued: ["waiting its turn", "line mein hai"], working: ["being worked on", "chal raha hai"], waiting: ["needs your yes", "tumhari haan chahiye"],
  done: ["done", "ho gaya"], failed: ["not finished", "poora nahi hua"], stopped: ["stopped", "roka gaya"],
};

/** The answers that need no typing. A question in words has none. */
const answerChoices = (kind: Question["kind"], language: Language): Choices["list"] => {
  if (kind === "question") return [];
  const [yes, no] = kind === "approve"
    ? [inWords(language, "Yes, go ahead", "Haan, kar do"), inWords(language, "No", "Nahi")]
    : [inWords(language, "I’ve done it", "Ho gaya"), inWords(language, "Skip it", "Chhod do")];
  return [{ label: yes, say: "yes" }, { label: no, say: "no" }];
};
const ringChoices = ({ mood, person, language }: Ring): Choices["list"] => {
  if (mood === "checking") return [{ label: inWords(language, "Yes", "Haan"), say: "yes" }, { label: inWords(language, "Not yet", "Abhi nahi"), say: "no" }];
  const later = { label: inWords(language, "In 10 min", "10 min baad"), say: "in 10 min" };
  return person
    ? [{ label: inWords(language, "Call", "Call"), say: "call" }, { label: inWords(language, "Message", "Message"), say: "message" }, later]
    : [{ label: inWords(language, "Doing it", "Karta hoon"), say: "doing it" }, { label: inWords(language, "Done", "Ho gaya"), say: "done" }, later];
};
const STILL_OPEN = ["This one still waits for you. The rest goes on without it.", "Ye abhi bhi tumhare jawab ke liye ruka hai. Baaki kaam chalta rahega."] as const;
const newName = () => randomBytes(6).toString("hex");

const howToReply = ({ mood, person, language }: Ring) => {
  if (mood === "checking") return howToAnswer.approve(language);
  return person
    ? inWords(language, "Reply *call*, *message* or *in 10 min*.", "Reply *call*, *message* ya *10 min baad*.")
    : inWords(language, "Reply *doing it*, *done* or *in 10 min*.", "Reply *karta hoon*, *ho gaya* ya *10 min baad*.");
};

/** "2 done" ticks off the second thing on the last reminder. */
const TICKED = /^(\d{1,2})?\s*(ho gaya|hogaya|kar diya|done|finished|हो गया|कर दिया)$/u;
type Asked = { id: string; question: Question; about: string; at: number | null; /** They went on to something else, so a newer question may take its place. */ isPassed?: boolean };
/** What one message led to: the jobs that started, and what there is to say about it. */
type Taken = { started: readonly string[]; parts: readonly string[]; /** What went on the user's own list. */ kept: readonly Kept[]; unclear: readonly Kept[] };
const NOTHING_TAKEN: Taken = { started: [], parts: [], kept: [], unclear: [] };
type Options = {
  /** True while the user is focused at the laptop. */
  isHolding: () => boolean;
  /** True while they are focused and started that from the phone. Then nothing disturbs them there before the break. */
  isHoldingAll?: () => boolean;
  /** Everything the board can do, for the pages in a chat that can show them. */
  office?: () => Office;
  line: Line; tasks: () => Tasks; past: readonly Task[];
  /** What marks the jobs that were sent in this chat. */
  from?: Source;
  /** False while they write in another chat. Questions from the laptop then go there. */
  isInUse?: () => boolean;
  shot: (id: string) => Promise<Buffer | null>; listen: (audio: Buffer, type: string) => Promise<string>;
  give: (text: string, isSpoken: boolean, files: readonly string[], sentAt: number, own?: string) => Promise<Given>;
  /** Keeps a photo or PDF in the work folder, and returns where it is. */
  attach: (name: string, data: Buffer) => Promise<string>;
  /** Reads a file a job made. Null if it is not in the work folder, or too big to send. */
  openFile: (file: string) => Promise<Buffer | null>;
  /** Takes an answer to a reminder. Returns what to say back, or null if the message was about something else. */
  answerRing: (text: string) => Promise<string | null>;
  /** Shows on the board what waited for the laptop. Returns how to tell which jobs were in each message. */
  arrived?: (messages: readonly { text: string; sentAt: number }[]) => (index: number, text: string, taskIds: readonly string[]) => void;
  /** Tells a yes or no from a reply in any words. Null if it is neither. */
  understand?: typeof meaningOf;
  /** Tells a new request from an answer to a question that takes any words. */
  leavesOpen?: typeof isSomethingElse;
  /** Tells whether a message goes with a photo that waits for the words. */
  isForPhoto?: typeof isAboutPhoto;
  /** What is written in a file, as far as it was read by now. */
  textOf?: (files: readonly string[]) => Promise<string>;
  /** Where photos that wait for the words are remembered, and when to ask about them again. */
  waiting?: Waiting; photoAgainMs?: readonly number[];
  /** True on our server, where no laptop has a part in it. */
  isAway?: boolean;
};

/** Takes jobs from the user's phone, and sends back results, pictures and questions. */
export function createPhone({ isHolding, isHoldingAll, office, line, tasks, past, shot, listen, give, attach, openFile, answerRing, arrived, understand = meaningOf, leavesOpen = isSomethingElse, isForPhoto = isAboutPhoto, textOf = async () => "", waiting, photoAgainMs, from = "phone", isInUse = () => true, isAway = isOnServer }: Options) {
  let told: ReadonlySet<string> = new Set(past.map(({ id }) => id));
  let asked: Asked | null = null;
  /** Older questions that a newer one took the place of. Their buttons still work, and they are asked again once nothing newer is open. */
  let passed: readonly Asked[] = [];
  let alreadyAsked: readonly Question[] = [];
  let reminded: readonly string[] = [];
  let rang: { at: number; about: string } | null = null;
  let isStopped = false;
  let heardAt = 0;
  /** The jobs that waited for the laptop, until it was said how they went. */
  let waited: readonly string[] = [];
  /** What they last wrote or said here. English until they use something else. */
  let spoken: Language = "English";
  const words = (english: string, hinglish: string) => inWords(spoken, english, hinglish);
  function noteLanguage(text: string) {
    const language = languageOf(text);
    // "Yes" and "status" are the same word for everyone, so a short English reply changes nothing.
    if (language !== "English" || text.trim().split(/\s+/).length >= WORDS_THAT_TELL) spoken = language;
  }

  const say = (text: string, extras?: Extras) => line.send(text, extras).catch((cause) => console.error(`${line.name} could not send that:`, cause.message));
  async function pictureOf(id: string): Promise<Extras> {
    const data = await shot(id);
    return data ? { file: { data, type: "image/jpeg" } } : {};
  }

  /** One after the other, so every file comes right below the job it belongs to. */
  let results: Promise<void> = Promise.resolve();
  /** The details of the last result, for when they ask for more. */
  let lastDetails = "";
  async function sendResult(task: Task) {
    lastDetails = task.result?.details ?? "";
    await say(resultText(task, { isShort: !line.board, sendsFiles: Boolean(line.sendDocument) }), await pictureOf(task.id));
    await sendFiles(task);
  }
  async function sendFiles(task: Task) {
    if (!line.sendDocument) return;
    for (const file of (task.result?.files ?? []).slice(0, MAX_DOCUMENTS)) {
      const data = await openFile(file).catch(() => null);
      const isSent = data !== null && await line.sendDocument(basename(file), data).then(() => true, (cause) => { console.error(`${line.name} could not send a file:`, cause.message); return false; });
      if (!isSent) await say(words(`I couldn’t send ${basename(file)} here.${isAway ? "" : " It’s on the laptop."}`, `${basename(file)} yahan nahi bhej paya.${isAway ? "" : " Laptop pe rakhi hai."}`));
    }
  }

  const app = line.board && office ? createApp({ board: line.board, office, say, shot, sendFiles, isHinglish: () => spoken === "Hinglish" }) : null;
  /** From the phone, or looked at from there. */
  const isTheirsToHear = ({ id, note }: Task) => note.from === from || Boolean(app?.isFollowed(id));
  /** One chat's question never turns up in the other. */
  const mayFollowHere = (task: Task) => !isFromPhone(task.note.from) && isInUse();

  const isOpen = ({ id, question }: Asked) => tasks().list().find((task) => task.id === id)?.question === question;
  /** One question at a time, so a "yes" can only ever mean the one on the screen. */
  async function askNext(list: readonly Task[]) {
    passed = passed.filter(isOpen);
    if (asked && !isOpen(asked)) asked = null;
    // While a page waits for words, a question would take them for its answer.
    if ((asked && !asked.isPassed) || app?.waitsSince()) return;
    const isTheirs = (task: Task) => isTheirsToHear(task) || (mayFollowHere(task) && Date.now() - (waitingSince.get(task.id) ?? Date.now()) > FOLLOWS_AFTER_MS);
    const task = list.find((item) => item.question && !alreadyAsked.includes(item.question) && isTheirs(item));
    if (task?.question) {
      if (asked) passed = [...passed, asked];
      alreadyAsked = [...alreadyAsked, task.question];
      await putQuestion(task, { id: task.id, question: task.question, about: newName(), at: null });
      return;
    }
    const left = passed.at(-1);
    const itsTask = list.find(({ id }) => id === left?.id);
    if (asked || !left || !itsTask) return;
    passed = passed.slice(0, -1);
    await putQuestion(itsTask, { ...left, isPassed: false }, STILL_OPEN);
  }
  async function putQuestion(task: Task, mine: Asked, intro?: typeof STILL_OPEN) {
    asked = mine;
    const buttons = answerChoices(mine.question.kind, task.note.language);
    const picture = await pictureOf(task.id);
    try {
      await line.send(`${intro ? `${words(...intro)}\n\n` : ""}${askText(task, mine.question)}`, { ...picture, ...(buttons.length > 0 ? { choices: { about: mine.about, list: buttons } } : {}) });
      if (asked === mine) asked = { ...mine, at: Date.now() };
    } catch (cause) {
      console.error(`The question could not be sent to ${line.name}. It can still be answered on the laptop.`, cause);
      if (asked === mine) asked = null;
      if (intro) passed = [...passed, mine];
    }
  }
  /** They sent something new while a question was open. It is shown once more, and from then on it holds nothing up. */
  async function passOver(open: Asked | null) {
    if (!open || asked?.question !== open.question || open.isPassed || !isOpen(open)) return;
    const task = tasks().list().find(({ id }) => id === open.id);
    if (!task) return;
    await putQuestion(task, { ...open, isPassed: true }, STILL_OPEN);
  }

  let waitingSince: ReadonlyMap<string, number> = new Map();
  function review(all: readonly Task[]) {
    // While they work together, only jobs that came from the phone may disturb the phone.
    const list = isHoldingAll?.() ? [] : isHolding() ? all.filter(isTheirsToHear) : all;
    // A job that was over and goes on again has a new result to tell.
    told = new Set([...told].filter((id) => { const task = all.find((item) => item.id === id); return !task || isOver(task); }));
    waitingSince = new Map(list.filter(({ status }) => status === "waiting").map(({ id }) => [id, waitingSince.get(id) ?? Date.now()]));
    for (const task of list.filter((item) => isOver(item) && !told.has(item.id))) {
      told = new Set([...told, task.id]);
      if (isTheirsToHear(task) && task.status !== "stopped") results = results.then(() => sendResult(task)).catch((cause) => console.error("A result could not be sent to the phone:", cause));
    }
    tellIfOver(all);
    void askNext(list);
  }

  async function sendStatus() {
    const list = tasks().list();
    const lastNote = list.at(-1)?.note.id;
    const current = list.filter((task) => !isOver(task) || task.note.id === lastNote);
    if (current.length === 0) { await say(words("Nothing is going on right now.", "Abhi koi kaam nahi chal raha.")); return; }
    await say(current.map((task) => ({ ...task, now: isReady(task) ? [readyWords(task).long, readyWords(task).hinglish] as const : STATUS_WORDS[task.status] })).map(({ title, status, steps, now }) => `• ${title}: ${words(...now)}${status === "working" && steps.length ? ` (${steps.at(-1)?.text})` : ""}`).join("\n"));
    for (const { id, title } of current.filter(({ status }) => status === "working").slice(0, MAX_PICTURES)) {
      const picture = await pictureOf(id);
      if (picture.file) await say(title, picture);
    }
  }

  /** What only the user can do, as a numbered list. */
  async function tellLeft(open: readonly Task[]) {
    if (open.length === 0) { await say(words("Nothing is left for you.", "Tumhare liye kuch baaki nahi hai.")); return; }
    reminded = open.map(({ id }) => id);
    const lines = open.map(({ title, question, result, due }, index) => `${index + 1}. *${title}*${due ? ` (last date ${due})` : ""}\n${question ? `${words("Waiting for your answer", "Tumhare jawab ka intezaar")}: ${question.text}` : stepLine(result?.yourStep)}`);
    await say(`${words("Only this is left", "Bas itna baaki hai")}:\n\n${lines.join("\n\n")}\n\n${words("When one is done, send its number: *1 done*", "Jo ho jaaye, uska number bhejo: *1 ho gaya*")}`);
  }

  /** True if the message answered the open question. A message sent before the question can't be its answer. */
  function takeAnswer(text: string, sentAt: number, open = asked): boolean {
    if (!open?.at || sentAt < Math.floor(open.at / SECOND) * SECOND || !isOpen(open)) return false;
    const { id, question } = open;
    const answer = question.kind === "question" ? text : readAnswer(text);
    return answer !== null && tasks().answer(id, answer);
  }

  /** A yes or no in their own words, such as "theek hai kar do". Anything longer may hold more than an answer, and is read as a message. */
  async function takeLooseAnswer(text: string, sentAt: number): Promise<boolean> {
    const open = asked;
    if (!open?.at || open.question.kind === "question" || text.length > LONGEST_ANSWER || sentAt < Math.floor(open.at / SECOND) * SECOND) return false;
    const { id, question } = open;
    const answer = await understand(question.text, text, question.kind === "takeover");
    // It may have been answered on the laptop in the meantime.
    if (!answer || asked !== open || !isOpen(open) || !tasks().answer(id, answer)) return false;
    await say(answer === "yes" ? words("Okay, going ahead.", "Theek hai, ho jaayega.") : words("Okay, leaving that.", "Theek hai, rehne dete hain."));
    return true;
  }

  async function takeTick(text: string): Promise<boolean> {
    const match = TICKED.exec(plain(text));
    if (!match || reminded.length === 0) return false;
    if (!match[1] && reminded.length > 1) { await say(words("Which one? Send its number, like *1 done*.", "Kaunsa? Number ke saath bhejo, jaise *1 ho gaya*.")); return true; }
    const id = reminded[Number(match[1] ?? 1) - 1];
    const task = tasks().list().find((item) => item.id === id);
    await say(task && tasks().tickStep(task.id, true) ? writtenCut({ title: task.title, hungDays: task.putOffDays }, spoken === "Hinglish") : words("Nothing is left under that number.", "Us number pe kuch baaki nahi hai."));
    return true;
  }

  /** A pressed button only ever answers the question it was under. */
  async function takePress({ text, about, message, sentAt }: Incoming) {
    if (about === PAGE) { await app?.press(text, message); return; }
    if (about === rang?.about) {
      const reply = await answerRing(text);
      if (reply !== null) { if (reply) await say(reply); return; }
    }
    const open = [...(asked ? [asked] : []), ...passed].find((item) => item.about === about);
    if (open && takeAnswer(text, sentAt, open)) return;
    await say(words("That question is closed, so this button did nothing.", "Woh sawaal band ho chuka hai, toh is button se kuch nahi hua."));
  }

  async function handle(incoming: Incoming, ready?: Message) {
    if (incoming.about) { await takePress(incoming); return; }
    if (incoming.command && await app?.command(incoming.command, incoming.text.replace(/^\w+\s*/, "").trim())) return;
    const message = ready ?? await read(incoming);
    if (!message) return;
    const { text, files, isSpoken, own = incoming.own } = message;
    const waitsSince = app?.waitsSince() ?? 0;
    const isForPage = waitsSince > (rang?.at ?? 0);
    if (app && waitsSince && isForPage && !incoming.command) { await app.take(text, files); return; }
    if (STATUS.has(plain(text))) { await sendStatus(); return; }
    if (LEFT.test(plain(text))) { await tellLeft(needsUser(tasks().list())); return; }
    if (MORE.has(plain(text)) && lastDetails) { await say(lastDetails); return; }
    if (CANCEL.has(plain(text))) { await stopAll(); return; }
    // "1 done" means the first on the list they were sent, whatever else is open.
    if (/^\d/.test(text) && await takeTick(text)) return;
    // With a job's question and a reminder both open, the one that came last is the one being answered.
    if (rang && rang.at > (asked?.at ?? 0) && incoming.sentAt >= Math.floor(rang.at / SECOND) * SECOND) {
      const reply = await answerRing(text);
      if (reply !== null) { if (reply) await say(reply); return; }
    }
    const open = asked;
    const isNew = open?.question.kind === "question" && !readAnswer(text) && await leavesOpen(open.question.text, text);
    if (!isNew && takeAnswer(text, incoming.sentAt)) return;
    if (await takeTick(text)) return;
    if (files.length === 0 && await takeLooseAnswer(text, incoming.sentAt)) return;
    if (readAnswer(text)) { await say(words("There is no open question right now.", "Abhi koi sawaal khula nahi hai.")); return; }
    const { isShown, ...taken } = await takeWork(text, isSpoken, files, incoming.sentAt, own);
    if (!isShown) await tellTaken(taken);
    await passOver(open);
  }

  const tellFacts = (facts: readonly string[]) => `${words("I’ll remember this about you", "Tumhare baare me yaad rakh liya")}:\n${facts.map((fact) => `• ${fact}`).join("\n")}`;

  /** Starts what is in a message, and says in words what became of it. */
  async function takeWork(text: string, isSpoken: boolean, files: readonly string[], sentAt: number, own = text): Promise<Taken & { isShown?: boolean }> {
    const known = new Set(tasks().list().map(({ id }) => id));
    const { now, later, rang: late = [], passedOn = [], noted = [], facts = [], unseen = [], kept = [], unclear = [], isChatter = false, isLift = false, listed } = await give(text, isSpoken, files, sentAt, own);
    const heard = isSpoken ? [`🎙️ “${own}”`] : [];
    // The first move comes as a page.
    if (isLift) { if (heard.length > 0) await say(heard[0]); await app?.show("lift"); return { ...NOTHING_TAKEN, isShown: true }; }
    const started = tasks().list().filter(({ id, note }) => !known.has(id) && note.from === from).map(({ id }) => id);
    // Jobs that started get a message that follows them, so only the rest is said here.
    const isFollowed = app !== null && started.length > 0;
    const titles = isFollowed ? later : [...now, ...later];
    const parts = [
      listed !== undefined && tellList(listed, words("en", "hi") === "hi"),
      noted.length > 0 && `${words("From now on", "Aage se yaad rahega")}: ${noted.join(", ")}`,
      facts.length > 0 && tellFacts(facts),
      passedOn.length > 0 && `${words("Passed on to", "Bata diya")}: ${passedOn.join(", ")}`,
      titles.length > 0 && `${isFollowed || now.length === 0 ? words("Kept for later", "Baad ke liye rakh liya") : isAway ? words("Okay, I’m on it", "Theek hai, main karta hoon") : words("Okay, the laptop is on it", "Theek hai, laptop sambhal lega")}:\n${titles.map((title) => `• ${title}`).join("\n")}`,
      late.length > 0 && `${words("Its time has passed, so I’m asking you now", "Iska time nikal gaya, isliye abhi pooch raha hoon")}: ${late.join(", ")}`,
      unseen.length > 0 && words(`I can’t notice when you open ${unseen.join(" or ")}. Give me a time or a website instead.`, `${unseen.join(" ya ")} kab khulta hai, ye pata nahi chalta. Time ya website bata do.`),
    ].filter((part) => part !== false);
    // Thanks that were sent while the laptop was off need no answer any more.
    if (isChatter && parts.length === 0) return { ...NOTHING_TAKEN, parts: hasWaited({ sentAt }) ? [] : [words("Okay. Send me the next thing whenever it comes to mind.", "Theek hai. Agla kaam jab yaad aaye, bhej dena.")] };
    return { started, parts: [...heard, ...parts], kept, unclear };
  }
  /** What stays with the user, in one message where each thing can be ticked off. */
  async function tellKept(kept: readonly Kept[], unclear: readonly Kept[]) {
    const lines = kept.map(({ title, due }) => `👉 ${title}${due ? ` (last date ${due})` : ""}`).join("\n");
    const unsure = unclear.map(({ title }) => `“${title}”`).join(", ");
    const text = [
      kept.length > 0 && `*${words("On your list", "Tumhari list me")}*\n${words("Only you can do", "Ye tumhe hi karna hai")}${kept.length === 1 ? words(" this one", "") : words(" these", "")}. ${words("Give me a time, such as “gym at 7”, and I’ll remind you.", "Time bata do, jaise “gym 7 baje”, to main yaad dila dunga.")}\n\n${lines}`,
      unclear.length > 0 && words(`I’m not sure what to do with ${unsure}, so I kept it on your list. Tell me a little more and I’ll start.`, `${unsure} me kya karna hai, samajh nahi aaya, isliye list me rakh liya. Thoda aur batao, main shuru karta hoon.`),
    ].filter(Boolean).join("\n\n");
    await (app ? app.kept([...kept, ...unclear], text) : say(text));
  }
  async function tellTaken({ started, parts, kept, unclear }: Taken) {
    if (app && started.length > 0) await app.order(started, parts.map((part) => `${part}\n\n`).join(""));
    else if (parts.length > 0) await say(parts.join("\n\n"));
    if (kept.length + unclear.length > 0) await tellKept(kept, unclear);
  }

  /** Voice notes and files become words, with the files kept in the work folder. Null if something was wrong, which was said. */
  async function read(incoming: Incoming): Promise<Message | null> {
    const voice = await incoming.voice();
    const files: string[] = [];
    // One after the other, so two photos in one message don't fight over a name.
    try {
      for (const { name, data } of voice ? [] : await incoming.files()) files.push(await attach(name, data));
    } catch (cause: any) {
      console.error(`A file from ${line.name} could not be kept:`, cause.message);
      await say(words(`I couldn’t take that file. ${cause.message}.`, `Ye file nahi le paya. ${cause.message}.`));
      return null;
    }
    const text = withFiles(voice ? await listen(voice.audio, voice.type) : incoming.text, files);
    if (!text) { await say(words("I couldn’t make that out. Write it, or send a voice note or a photo.", "Kuch samajh nahi aaya. Likh do, ya voice note ya photo bhejo.")); return null; }
    if (files.length === 0 || incoming.text) noteLanguage(incoming.text || text);
    return { text, files, isSpoken: voice !== null };
  }

    /** The name of the question under the photo that waits, so its buttons can't answer a newer one. */
  let photoAbout = "";
  let photoAskedAt = 0;
  function askPhoto(isAgain: boolean) {
    photoAbout = newName();
    photoAskedAt = Date.now();
    return say(askWhat(photos.files(), isAgain, words), { choices: photoChoices(photoAbout, words) });
  }
  const photos = createPhotoFirst({
    store: waiting, againMs: photoAgainMs,
    askAgain: () => { if (isAsking() || isHoldingAll?.()) return false; void askPhoto(true); return true; },
  });
  /** Whether a photo could be what was asked for. */
  const isWanted = () => Boolean((asked?.question.kind === "question" && !asked.isPassed && isOpen(asked)) || app?.waitsSince());
  /** Whether these words answer a question that came after the one about the photo. */
  async function isForNewerQuestion(text: string): Promise<boolean> {
    if (app?.waitsSince() || (rang && rang.at > photoAskedAt)) return true;
    if (!asked?.at || asked.at < photoAskedAt || asked.isPassed || !isOpen(asked)) return false;
    const { question } = asked;
    return question.kind === "question" ? !(await leavesOpen(question.text, text)) : text.length <= LONGEST_ANSWER && await understand(question.text, text, question.kind === "takeover") !== null;
  }
  const goesWithPhoto = async (text: string) => photos.isHolding() && isForPhoto(text, await textOf(photos.files()));
  async function leavePhoto() { photos.release(); await say(words("Okay, leaving it.", "Theek hai, rehne dete hain.")); }

  async function take(incoming: Incoming) {
    try {
      // A photo without a word waits for the words, however long that takes.
      if (isBare(incoming) && !isWanted()) {
        const message = await read(incoming);
        if (message) { photos.hold(message.files); await askPhoto(false); }
      } else if (photos.isHolding() && !incoming.hasFiles && !incoming.command) await takeWithPhoto(incoming);
      else await handle(incoming);
    } finally { await settle(incoming); }
  }
  /** The next words or button, while a photo waits. */
  async function takeWithPhoto(incoming: Incoming) {
    if (incoming.about) {
      if (incoming.about !== photoAbout) await handle(incoming);
      else if (incoming.text === LEAVE) await leavePhoto();
      else if (incoming.text === SEE) {
        const files = photos.release();
        const { isShown, ...taken } = await takeWork(withFiles("", files), false, files, incoming.sentAt);
        if (!isShown) await tellTaken(taken);
      }
      return;
    }
    const said = await read(incoming);
    if (!said) return;
    const plainText = plain(said.text);
    const isGoing = tasks().list().some((task) => task.note.from === from && !isOver(task));
    if (CANCEL.has(plainText) && isGoing) photos.release();
    else if (CANCEL.has(plainText) || (!isAsking() && (saysLeave(plainText) || readAnswer(said.text) === "no"))) { await leavePhoto(); return; }
    const isPlain = CANCEL.has(plainText) || STATUS.has(plainText) || LEFT.test(plainText) || MORE.has(plainText) || readAnswer(said.text) !== null;
    const isForIt = !isPlain && !(await isForNewerQuestion(said.text)) && await goesWithPhoto(said.text);
    await handle(incoming, isForIt ? together(photos.release(), said) : said);
    if (STATUS.has(plainText)) await askPhoto(true);
  }

  const isAsking = () => Boolean((asked && isOpen(asked)) || rang || app?.waitsSince());
  const isWork = ({ text, command }: Incoming) => !command && !STATUS.has(plain(text)) && !LEFT.test(plain(text)) && !MORE.has(plain(text)) && !readAnswer(text);
  /** After a short sleep, a reply still belongs to the question that is open. So only work that answers nothing has waited then. */
  function isLate(incoming: Incoming): boolean {
    if (hasWaited(incoming)) return true;
    const isReply = isAsking() || CANCEL.has(plain(incoming.text)) || TICKED.test(plain(incoming.text));
    return !isReply && isWork(incoming) && hasWaited(incoming, Date.now(), line.awakeSince?.());
  }

  /** Everything that was sent while the laptop was off. An old yes, "status" or menu means nothing any more. */
  async function handleWaited(all: readonly Incoming[]) {
    const open = asked;
    const work = all.filter(isWork);
    const isOnlyPhotos = work.every(isBare);
    if (work.length > 0) {
      for (const { text } of work) if (text) noteLanguage(text);
      if (isAway) await say(words("Sorry for the wait. Starting now.", "Thodi der ho gayi. Abhi shuru karta hoon."));
      else await say(isOnlyPhotos ? words("The laptop is back.", "Laptop khul gaya.") : work.length === 1
        ? words("The laptop is back, and I have your message. Starting now.", "Laptop khul gaya, tumhara message mil gaya. Abhi shuru karta hoon.")
        : words(`The laptop is back. You sent ${work.length} messages while it was off. Starting now.`, `Laptop khul gaya. Band tha tab tumne ${work.length} message bheje the. Abhi shuru karta hoon.`));
    }
    const sorted = work.length > 0 ? arrived?.(work) : undefined;
    let taken = NOTHING_TAKEN;
    for (const incoming of all) {
      if (work.includes(incoming)) {
        let found: { text: string; ids: readonly string[] } = { text: incoming.text, ids: [] };
        try {
          const said = await read(incoming);
          // A photo without a word waits for what was sent after it.
          if (said && isBare(incoming)) photos.hold(said.files);
          else if (said && CANCEL.has(plain(said.text))) { photos.release(); await stopAll(); }
          else if (said) {
            const message = !incoming.hasFiles && await goesWithPhoto(said.text) ? together(photos.release(), said) : said;
            const { started, parts, kept, unclear } = await takeWork(message.text, message.isSpoken, message.files, incoming.sentAt, message.own ?? incoming.own);
            taken = { started: [...taken.started, ...started], parts: [...taken.parts, ...parts], kept: [...taken.kept, ...kept], unclear: [...taken.unclear, ...unclear] };
            found = { text: message.text, ids: [...started, ...[...kept, ...unclear].map(({ id }) => id)] };
          }
        } catch (cause) { await tellFailed(cause); }
        sorted?.(work.indexOf(incoming), found.text, found.ids);
      }
      await settle(incoming);
    }
    waited = taken.started;
    await tellTaken(taken);
    if (work.length > 0) await passOver(open);
    if (work.some(isBare) && photos.isHolding()) await askPhoto(true);
    tellIfOver(tasks().list());
  }
  /** Once everything that waited is over, one line says how it went. */
  function tellIfOver(all: readonly Task[]) {
    const mine = all.filter(({ id }) => waited.includes(id));
    if (mine.length < 2 || !mine.every(isOver)) return;
    waited = [];
    const line = closingWords(mine, spoken);
    results = results.then(() => say(line));
  }

  const settle = (incoming: Incoming) => Promise.resolve(incoming.settled?.()).catch((cause) => console.error("A message could not be marked as read:", cause.message));
  async function tellFailed(cause: unknown) {
    console.error(`A message from ${line.name} failed:`, cause);
    await say(tellKeyTrouble(cause, spoken) ?? words("Something went wrong. Please send it once more.", "Kuch gadbad ho gayi. Ek baar phir bhej do."));
  }
  async function stopAll() {
    const stopped = tasks().list().filter(({ id, note }) => note.from === from && tasks().stop(id));
    await say(stopped.length > 0 ? `${words("Stopped", "Rok diya")}: ${stopped.map(({ title }) => title).join(", ")}` : words("There is nothing going on to stop.", "Rokne ke liye kuch chal nahi raha."));
  }

  async function pollForever() {
    let isDown = false;
    while (!isStopped) {
      try {
        const news = await line.poll();
        if (news.length > 0) heardAt = Date.now();
        const late = news.filter(isLate);
        if (late.length > 0) await handleWaited(late);
        for (const incoming of news.filter((item) => !late.includes(item))) {
          await take(incoming).catch(tellFailed);
        }
        isDown = false;
      } catch (cause: any) {
        if (!isDown) console.error(`${line.name} can't be reached. Still trying:`, cause.message);
        isDown = true;
      }
      review(tasks().list());
      if (!isDown && !line.followsEveryMs) void app?.look();
      await new Promise((done) => setTimeout(done, isDown ? TRY_AGAIN_MS : line.pauseMs));
    }
  }

  async function followForever(everyMs: number) {
    while (!isStopped) {
      await new Promise((done) => setTimeout(done, everyMs));
      review(tasks().list());
      await Promise.resolve(app?.look()).catch((cause) => console.error("A page on the phone was not updated:", cause.message));
    }
  }

  return {
    review,
    name: line.name,
    /** When something last came in here. */
    heardAt: () => heardAt,
    /** True if this chat has pages, and can so do everything the board can. */
    hasPages: app !== null,
    /** Sends the move of the moment, for a time when nobody pressed for it, such as after a rest. */
    showLift: () => void app?.show("lift").catch((cause) => console.error("The next move could not be sent to the phone:", cause.message)),
    /** Follows jobs that were started for the phone, but not by a message. */
    follow: (ids: readonly string[]) => void app?.order(ids).catch((cause) => console.error("The new jobs could not be shown on the phone:", cause.message)),
    /** Asks for the number of whoever a reminder is about. */
    askNumber: async (person: string) => { await app?.ask("number", { intro: `I don’t have a number for ${person} yet. ` }); },
    say: (text: string) => void say(text),
    /** What they answered was kept. `helped` are other jobs that had asked for the same, and go on now. */
    remembered: (facts: readonly string[], helped: readonly string[]) => void say([tellFacts(facts), helped.length > 0 && `${words("That was all I needed for this too", "Isse ye bhi ho jayega")}: ${helped.join(", ")}`].filter(Boolean).join("\n\n")),
    /** A reminder that is due. */
    ring(ring: Ring) {
      rang = { at: Date.now(), about: newName() };
      void say(`🔔 *${writtenQuestion(ring)}*\n${howToReply(ring)}`, { choices: { about: rang.about, list: ringChoices(ring) } });
    },
    unring() { rang = null; },
    /** The daily nudge, as a numbered list. */
    remind: (open: readonly Task[]) => void tellLeft(open),
    /** Sends a spoken summary, for people who sent a voice note. */
    sendVoice: (recording: Buffer) => say("", { file: { data: recording, type: "audio/mpeg" } }),
    start() { void photos.start(); void pollForever(); if (line.followsEveryMs) void followForever(line.followsEveryMs); },
    stop: () => { isStopped = true; photos.stop(); line.stop(); },
  };
}
export type Phone = ReturnType<typeof createPhone>;
