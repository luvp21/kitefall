import { withFiles } from "./attached.ts";
import { type Language, inWords, languageOf } from "./language.ts";
import type { Ring } from "./ring.ts";
import { writtenQuestion } from "./ring-words.ts";
import type { Given } from "./server.ts";
import type { Share } from "./share.ts";
import { writtenCut } from "./sky.ts";
import { type Task, type Tasks, isOver } from "./tasks.ts";
import type { Incoming, Line } from "./twilio.ts";
import type { Question } from "./worker.ts";
import { longWords } from "./youtube.ts";

const POLL_EVERY_MS = 2500;
/** A question from a job started on the laptop follows the user to the phone after this long. */
const FOLLOWS_AFTER_MS = 2 * 60_000;
const MAX_PICTURES = 2;
const SECOND = 1000;
const WORDS_THAT_TELL = 3;

const YES = new Set(["sure", "yes please", "yeah", "go ahead", "do it", "haan", "haa", "han", "ha", "haan ji", "ji haan", "ji", "yes", "yep", "haan kar do", "haan bhej do", "kar do", "हाँ", "हां", "हाँ जी", "हां जी", "जी हाँ", "जी हां", "जी", "हाँ कर दो", "हां कर दो", "कर दो", "ho gaya", "हो गया", "👍"]);
const NO = new Set(["no thanks", "don t", "dont", "don t do it", "skip it", "nahi", "nahin", "nai", "na", "no", "nope", "mat karo", "nahi mat karo", "rehne do", "नहीं", "नही", "ना", "मत करो", "नहीं मत करो", "रहने दो", "👎"]);
const STATUS = new Set(["status", "update", "any update", "how is it going", "what s going on", "what s happening", "kya hua", "kya chal raha hai", "kitna hua", "क्या हुआ", "क्या चल रहा है", "कितना हुआ", "स्टेटस"]);
const CANCEL = new Set(["cancel", "stop", "stop all", "stop everything", "cancel all", "cancel karo", "sab roko", "ruk jao", "रुक जाओ", "सब रोको", "कैंसल"]);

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
const resultText = ({ title, status, result, list, note }: Task) => {
  const pages = list?.length && !result?.details.includes(list[0].url) ? `\n\n${list.map((page, index) => `${index + 1}. ${page.title}${page.seconds ? ` (${longWords(page.seconds)})` : ""}\n${page.url}`).join("\n")}` : "";
  const files = result?.files.length ? `\n\nFiles: ${result.files.join(", ")}` : "";
  const step = result?.yourStep ? `\n\n👉 *${inWords(note.language, `Your ${result.yourStep.minutes} min`, `Bas tumhare ${result.yourStep.minutes} minute`)}:* ${result.yourStep.text}` : "";
  return `${status === "done" ? "✅" : "⚠️"} *${title}*\n${result?.summary ?? ""}${result?.details ? `\n\n${result.details}` : ""}${pages}${files}${step}`;
};
const STATUS_WORDS: Record<Task["status"], readonly [english: string, hinglish: string]> = {
  queued: ["waiting its turn", "line mein hai"], working: ["being worked on", "chal raha hai"], waiting: ["needs your yes", "tumhari haan chahiye"],
  done: ["done", "ho gaya"], failed: ["not finished", "poora nahi hua"], stopped: ["stopped", "roka gaya"],
};

const howToReply = ({ mood, person, language }: Ring) => {
  if (mood === "checking") return howToAnswer.approve(language);
  return person
    ? inWords(language, "Reply *call*, *message* or *in 10 min*.", "Reply *call*, *message* ya *10 min baad*.")
    : inWords(language, "Reply *doing it*, *done* or *in 10 min*.", "Reply *karta hoon*, *ho gaya* ya *10 min baad*.");
};

/** "2 done" ticks off the second thing on the last reminder. */
const TICKED = /^(\d{1,2})?\s*(ho gaya|hogaya|kar diya|done|finished|हो गया|कर दिया)$/u;
type Asked = { id: string; question: Question; at: number | null };
type Options = {
  /** True while the user is focused at the laptop. */
  isHolding: () => boolean;
  line: Line; share: Share; tasks: () => Tasks; past: readonly Task[];
  shot: (id: string) => Promise<Buffer | null>; listen: (audio: Buffer, type: string) => Promise<string>;
  give: (text: string, isSpoken: boolean, files: readonly string[]) => Promise<Given>;
  /** Keeps a photo or PDF in the work folder, and returns where it is. */
  attach: (name: string, data: Buffer) => Promise<string>;
  /** Takes an answer to a reminder. Returns what to say back, or null if the message was about something else. */
  answerRing: (text: string) => Promise<string | null>;
};

/** Takes jobs from one phone over WhatsApp, and sends back results, pictures and questions. */
export function createPhone({ isHolding, line, share, tasks, past, shot, listen, give, attach, answerRing }: Options) {
  let told: ReadonlySet<string> = new Set(past.map(({ id }) => id));
  let asked: Asked | null = null;
  let alreadyAsked: readonly Question[] = [];
  let reminded: readonly string[] = [];
  let rangAt: number | null = null;
  let isStopped = false;
  /** What they last wrote or said here. English until they use something else. */
  let spoken: Language = "English";
  const words = (english: string, hinglish: string) => inWords(spoken, english, hinglish);
  function noteLanguage(text: string) {
    const language = languageOf(text);
    // "Yes" and "status" are the same word for everyone, so a short English reply changes nothing.
    if (language !== "English" || text.trim().split(/\s+/).length >= WORDS_THAT_TELL) spoken = language;
  }

  const say = (text: string, link?: string | null) => line.send(text, link ?? undefined).catch((cause) => console.error("WhatsApp could not send that:", cause.message));
  async function pictureOf(id: string): Promise<string | null> {
    const picture = await shot(id);
    return picture && share.put(picture, "image/jpeg");
  }

  /** One question at a time, so a "yes" can only ever mean the one on the screen. */
  async function askNext(list: readonly Task[]) {
    if (asked && list.find(({ id }) => id === asked?.id)?.question !== asked.question) asked = null;
    if (asked) return;
    const isTheirs = (task: Task) => task.note.from === "phone" || Date.now() - (waitingSince.get(task.id) ?? Date.now()) > FOLLOWS_AFTER_MS;
    const task = list.find((item) => item.question && !alreadyAsked.includes(item.question) && isTheirs(item));
    if (!task?.question) return;
    const mine: Asked = { id: task.id, question: task.question, at: null };
    asked = mine;
    alreadyAsked = [...alreadyAsked, task.question];
    const link = await pictureOf(task.id);
    try {
      await line.send(askText(task, task.question), link ?? undefined);
      if (asked === mine) asked = { ...mine, at: Date.now() };
    } catch (cause) {
      console.error("The question could not be sent to WhatsApp. It can still be answered on the laptop.", cause);
      if (asked === mine) asked = null;
    }
  }

  let waitingSince: ReadonlyMap<string, number> = new Map();
  function review(all: readonly Task[]) {
    // While they work together, only jobs that came from the phone may disturb the phone.
    const list = isHolding() ? all.filter(({ note }) => note.from === "phone") : all;
    waitingSince = new Map(list.filter(({ status }) => status === "waiting").map(({ id }) => [id, waitingSince.get(id) ?? Date.now()]));
    for (const task of list.filter((item) => isOver(item) && !told.has(item.id))) {
      told = new Set([...told, task.id]);
      if (task.note.from === "phone" && task.status !== "stopped") void pictureOf(task.id).then((link) => say(resultText(task), link));
    }
    void askNext(list);
  }

  async function sendStatus() {
    const list = tasks().list();
    const lastNote = list.at(-1)?.note.id;
    const current = list.filter((task) => !isOver(task) || task.note.id === lastNote);
    if (current.length === 0) { await say(words("Nothing is going on right now.", "Abhi koi kaam nahi chal raha.")); return; }
    await say(current.map(({ title, status, steps }) => `• ${title}: ${words(...STATUS_WORDS[status])}${status === "working" && steps.length ? ` (${steps.at(-1)?.text})` : ""}`).join("\n"));
    for (const { id, title } of current.filter(({ status }) => status === "working").slice(0, MAX_PICTURES)) {
      const link = await pictureOf(id);
      if (link) await say(title, link);
    }
  }

  /** True if the message answered the open question. A message sent before the question can't be its answer. */
  function takeAnswer(text: string, sentAt: number): boolean {
    if (!asked?.at || sentAt < Math.floor(asked.at / SECOND) * SECOND) return false;
    const { id, question } = asked;
    if (tasks().list().find((task) => task.id === id)?.question !== question) return false;
    const answer = question.kind === "question" ? text : readAnswer(text);
    return answer !== null && tasks().answer(id, answer);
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

  async function handle(incoming: Incoming) {
    const voice = await incoming.voice();
    const files: string[] = [];
    // One after the other, so two photos in one message don't fight over a name.
    for (const { name, data } of voice ? [] : await incoming.files()) files.push(await attach(name, data));
    const text = withFiles(voice ? await listen(voice.audio, voice.type) : incoming.text, files);
    if (!text) { await say(words("I couldn’t make that out. Write it, or send a voice note or a photo.", "Kuch samajh nahi aaya. Likh do, ya voice note ya photo bhejo.")); return; }
    if (files.length === 0 || incoming.text) noteLanguage(incoming.text || text);
    if (STATUS.has(plain(text))) { await sendStatus(); return; }
    if (CANCEL.has(plain(text))) {
      const stopped = tasks().list().filter(({ id, note }) => note.from === "phone" && tasks().stop(id));
      await say(stopped.length > 0 ? `${words("Stopped", "Rok diya")}: ${stopped.map(({ title }) => title).join(", ")}` : words("There is nothing going on to stop.", "Rokne ke liye kuch chal nahi raha."));
      return;
    }
    // With a job's question and a reminder both open, the one that came last is the one being answered.
    if (rangAt !== null && rangAt > (asked?.at ?? 0) && incoming.sentAt >= Math.floor(rangAt / SECOND) * SECOND) {
      const reply = await answerRing(text);
      if (reply) { await say(reply); return; }
    }
    if (takeAnswer(text, incoming.sentAt)) return;
    if (await takeTick(text)) return;
    if (readAnswer(text)) { await say(words("There is no open question right now.", "Abhi koi sawaal khula nahi hai.")); return; }
    const { now, later, passedOn = [], noted = [], unseen = [] } = await give(text, Boolean(voice), files);
    const titles = [...now, ...later];
    const parts = [
      noted.length > 0 && `${words("From now on", "Aage se yaad rahega")}: ${noted.join(", ")}`,
      passedOn.length > 0 && `${words("Passed on to", "Bata diya")}: ${passedOn.join(", ")}`,
      titles.length > 0 && `${words("Okay, the laptop is on it", "Theek hai, laptop sambhal lega")}:\n${titles.map((title) => `• ${title}`).join("\n")}`,
      unseen.length > 0 && words(`I can’t notice when you open ${unseen.join(" or ")}. Give me a time or a website instead.`, `${unseen.join(" ya ")} kab khulta hai, ye pata nahi chalta. Time ya website bata do.`),
    ].filter(Boolean);
    const heard = voice ? `🎙️ “${text}”\n\n` : "";
    await say(heard + (parts.join("\n\n") || words("I found no job in that. What should I do?", "Isme koi kaam nahi mila. Batao kya karna hai?")));
  }

  async function pollForever() {
    let isDown = false;
    while (!isStopped) {
      try {
        for (const incoming of await line.poll()) {
          await handle(incoming).catch(async (cause) => { console.error("A WhatsApp message failed:", cause); await say(words("Something went wrong. Please send it once more.", "Kuch gadbad ho gayi. Ek baar phir bhejo.")); });
        }
        isDown = false;
      } catch (cause) {
        if (!isDown) console.error("WhatsApp can't be reached. Still trying:", cause);
        isDown = true;
      }
      review(tasks().list());
      await new Promise((done) => setTimeout(done, POLL_EVERY_MS));
    }
  }

  return {
    review,
    /** A reminder that is due. */
    ring(ring: Ring) {
      rangAt = Date.now();
      void say(`🔔 *${writtenQuestion(ring)}*\n${howToReply(ring)}`);
    },
    unring() { rangAt = null; },
    /** The daily nudge, as a numbered list. */
    remind(open: readonly Task[]) {
      reminded = open.map(({ id }) => id);
      const lines = open.map(({ title, question, result, due }, index) => `${index + 1}. *${title}*${due ? ` (last date ${due})` : ""}\n${question ? `${words("Waiting for your answer", "Tumhare jawab ka intezaar")}: ${question.text}` : `${result?.yourStep?.text} (${result?.yourStep?.minutes} min)`}`);
      void say(`${words("Only this is left", "Bas itna baaki hai")}:\n\n${lines.join("\n\n")}\n\n${words("When one is done, send its number: *1 done*", "Jo ho jaaye, uska number bhejo: *1 ho gaya*")}`);
    },
    /** Sends a spoken summary, for people who sent a voice note. */
    sendVoice: async (recording: Buffer) => { const link = share.put(recording, "audio/mpeg"); if (link) await say("", link); },
    start: () => void pollForever(),
    stop: () => { isStopped = true; share.stop(); },
  };
}
export type Phone = ReturnType<typeof createPhone>;
