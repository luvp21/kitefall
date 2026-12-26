import { z } from "zod";
import type { Detail } from "./details.ts";
import { isLastDay } from "./last-dates.ts";
import type { Ring } from "./ring.ts";
import { inWords } from "./language.ts";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

export const KINDS = ["call", "message", "later", "going", "do_it", "done", "skip"] as const;
const MAX_SNOOZE = 720;
const MAX_MESSAGE = 600;
export type Heard = { kind: (typeof KINDS)[number]; minutes?: number };

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
type Asking = Pick<Ring, "person" | "title" | "details" | "mood" | "at" | "language" | "moment" | "step" | "moves">;
/** The laptop was off at its time, or they asked for it to come back later. */
const LATE_MS = 5 * 60_000;
const asClause = (sentence: string) => sentence.trim().replace(/[.!।]+$/u, "");
/** What is said out loud. Bulbul reads Hindi words best in Devanagari. */
export function spokenQuestion({ person, title, details, mood, language, moment, step, moves, at = Infinity }: Omit<Asking, "at"> & { at?: number }, now = Date.now()): string {
  if (mood === "checking") return person ? inWords(language, `Did you get to talk to ${person}?`, `${person} से बात हो गई?`) : inWords(language, `${title}. Is it done?`, `${title}. हो गया?`);
  if (moment) {
    const [happened, hua] = moment.kind === "site" ? [`${moment.name} is open.`, `${moment.name} खुल गया।`] : ["Welcome back.", "Welcome back!"];
    if (person) return inWords(language, `${happened} You wanted to talk to ${person}. Do you want to call now, or send a message instead?`, `${hua} ${person} से बात करनी थी। अभी call करें, या message भेज दें?`);
    const first = moves[0] ? ` ${moves[0].say}` : "";
    return inWords(language, `${happened} You wanted to do this first: ${title}.${first} Start now, or in ten minutes?`, `${hua} पहले ये करना था: ${title}.${first} अभी शुरू करें, या दस मिनट बाद?`);
  }
  if (step) {
    const [day, din] = isLastDay(step.lastDate) ? ["Today", "आज"] : ["Tomorrow", "कल"];
    return inWords(language, `${day} is the last day for this: ${asClause(details)}. Will you do it now, or a little later?`, `${din} आखिरी दिन है: ${asClause(details)}. अभी कर लोगे, या थोड़ी देर बाद?`);
  }
  if (person && now - at > LATE_MS) return inWords(language, `You wanted to call ${person} at ${clock.format(at)}. Do you want to call now, or send a message instead?`, `${person} को ${clock.format(at)} पर call करना था। अभी call करें, या message भेज दें?`);
  return person
    ? inWords(language, `It's nearly time to call ${person}. Do you want to call now, or send a message instead?`, `${person} को call करने का time हो रहा है। अभी call करें, या message भेज दें?`)
    : inWords(language, `A reminder: ${title}. Will you do it now, or a little later?`, `याद दिला रहा हूँ: ${title}. अभी कर लोगे, या थोड़ी देर बाद?`);
}
/** The same for the pop-up and the phone. */
export function writtenQuestion({ person, title, details, mood, at, language, moment, step, moves }: Asking, now = Date.now()): string {
  if (mood === "checking") return person ? inWords(language, `Did you get to talk to ${person}?`, `${person} se baat ho gayi?`) : inWords(language, `${title}: is it done?`, `${title}: ho gaya?`);
  if (moment) {
    const [happened, hua] = moment.kind === "site" ? [`${moment.name} is open.`, `${moment.name} khul gaya.`] : ["Welcome back.", "Welcome back!"];
    if (person) return inWords(language, `${happened} Call ${person} now, or send a message instead?`, `${hua} ${person} ko abhi call karein ya message bhej dein?`);
    const [first] = moves;
    return inWords(language, `${happened} First: ${title}.${first ? `\nStart with this, about ${first.minutes} min: ${first.text}` : ""}`, `${hua} Pehle ye: ${title}.${first ? `\nBas isse shuru karo, ${first.minutes} min: ${first.text}` : ""}`);
  }
  if (step) {
    const [day, din] = isLastDay(step.lastDate) ? ["Today", "Aaj"] : ["Tomorrow", "Kal"];
    return inWords(language, `${day} is the last day for this: ${asClause(details)}. Do it now, or a little later?`, `${din} aakhri din hai: ${asClause(details)}. Abhi kar loge ya thodi der baad?`);
  }
  const time = clock.format(at);
  if (person && now - at > LATE_MS) return inWords(language, `This was for ${time}. Call ${person} now, or send a message instead?`, `Ye ${time} ke liye tha. ${person} ko abhi call karein ya message bhej dein?`);
  return person
    ? inWords(language, `It’s almost ${time}. Call ${person} now, or send a message instead?`, `${time} ho rahe hain. ${person} ko abhi call karein ya message bhej dein?`)
    : inWords(language, `${title} (${time}). Do it now, or a little later?`, `${title} (${time}). Abhi kar loge ya thodi der baad?`);
}

const UNDERSTAND = defineTool("understand", "Save what the user wants to do about the reminder.", {
  kind: { type: "string", enum: [...KINDS, "unclear"], description: "call: call the person now. message: send a message instead. later: remind again later. going: they are starting it now. do_it: they want Kitefall to do it. done: it is already done. skip: not today, forget it. unclear: none of these, you can't tell, or they ask for a job of its own, whatever it is." },
  minutes: { type: "integer", description: "Only for later: after how many minutes. 10 if they didn't say." },
});

/** What a spoken or typed answer means. Null if it can't be told, so nothing is ever guessed. */
export async function understand(ring: Ring, said: string): Promise<Heard | null> {
  const prompt = `A reminder app asked: "${writtenQuestion(ring)}" Now it is ${clock.format(Date.now())}. The user answers in English, Hindi, Hinglish or another Indian language. ${ring.mood === "checking" ? "Yes means done. No means later." : ring.person ? "Yes alone means call." : "Yes alone means going."} People also send new jobs while a reminder is open, such as finding, opening, writing or booking something. That is no answer to the reminder, so save it as unclear.`;
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt }, { role: "user", content: said }], [UNDERSTAND], undefined, "understand");
  const { kind, minutes } = z.object({ kind: z.enum([...KINDS, "unclear"]).catch("unclear"), minutes: z.number().catch(0) }).parse(move?.args);
  if (kind === "unclear") return null;
  return kind === "later" ? { kind, minutes: minutes >= 1 ? Math.min(MAX_SNOOZE, Math.round(minutes)) : undefined } : { kind };
}

const WRITE = defineTool("write", "Write the message.", { message: { type: "string", description: "The message itself, 1 to 2 short sentences, the way someone texts a person close to them." } });
const TEXTS = {
  english: 'Write it in English. Examples: "Hey Mum, any thoughts on the Diwali tickets?" "Dad, how are you? All good there?" "Hi Rohit, could you send me the physics notes?"',
  hinglish: 'Write it in casual Hinglish in English letters. Avoid words that show whether the user is a man or a woman, such as "raha tha" or "karungi". Examples: "Mumma, Diwali ki tickets ka kya socha?" "Papa, kaise ho aap? Sab theek?" "Rohit, physics ke notes bhej dena please."',
};

/** A short message to send instead of calling. */
export async function writeMessage({ person, title, details, language }: Ring, about = ""): Promise<string> {
  const prompt = `The user meant to call someone now, but will send a WhatsApp message instead. Write it for them, as the user speaking directly to that person.
Use only what the reminder says. Never invent news, plans, reasons, promises or a time, and don't mention the call or the reminder. If the reminder has no topic, only ask warmly how they are. No emoji, no signature.
${language === "English" || language === "Hinglish" ? inWords(language, TEXTS.english, TEXTS.hinglish) : `Write it in casual ${language}, in its own script.`}${about}`;
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt }, { role: "user", content: `To: ${person}\nReminder: ${title}\n${details}` }], [WRITE], undefined, "write");
  return z.object({ message: z.string().trim().min(1) }).parse(move?.args).message.slice(0, MAX_MESSAGE);
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
export const numberLabel = (person: string) => `${person}’s number`;
/** A number that can be dialled from anywhere. Ten digits are taken as an Indian number. Null if it isn't one. */
export function readNumber(text: string): string | null {
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10 && !text.trim().startsWith("+")) return `+91${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}
export function findNumber(person: string, list: readonly Detail[]): string | null {
  const saved = person && list.find(({ label }) => plain(label) === plain(numberLabel(person)));
  return saved ? readNumber(saved.value) : null;
}
