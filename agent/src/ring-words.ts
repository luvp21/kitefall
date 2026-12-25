import { z } from "zod";
import type { Detail } from "./details.ts";
import type { Ring } from "./ring.ts";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

export const KINDS = ["call", "message", "later", "going", "do_it", "done", "skip"] as const;
const MAX_SNOOZE = 720;
const MAX_MESSAGE = 600;
export type Heard = { kind: (typeof KINDS)[number]; minutes?: number };

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
/** What is said out loud. Bulbul reads Hindi words best in Devanagari. */
export function spokenQuestion({ person, title, mood }: Pick<Ring, "person" | "title" | "mood">): string {
  if (mood === "checking") return person ? `${person} से बात हो गई?` : `${title}. हो गया?`;
  return person ? `${person} को call करने का time हो रहा है। अभी call करें, या message भेज दें?` : `याद दिला रहा हूँ: ${title}. अभी कर लोगे, या थोड़ी देर बाद?`;
}
/** The same in English letters, for the pop-up and WhatsApp. */
export function writtenQuestion({ person, title, mood, at }: Pick<Ring, "person" | "title" | "mood" | "at">): string {
  if (mood === "checking") return person ? `${person} se baat ho gayi?` : `${title}: ho gaya?`;
  return person ? `${clock.format(at)} ho rahe hain. ${person} ko abhi call karein ya message bhej dein?` : `${title} (${clock.format(at)}). Abhi kar loge ya thodi der baad?`;
}

const UNDERSTAND = defineTool("understand", "Save what the user wants to do about the reminder.", {
  kind: { type: "string", enum: [...KINDS, "unclear"], description: "call: call the person now. message: send a message instead. later: remind again later. going: they are starting it now. do_it: they want Kitefall to do it. done: it is already done. skip: not today, forget it. unclear: none of these, or you can't tell." },
  minutes: { type: "integer", description: "Only for later: after how many minutes. 10 if they didn't say." },
});

/** What a spoken or typed answer means. Null if it can't be told, so nothing is ever guessed. */
export async function understand(ring: Ring, said: string): Promise<Heard | null> {
  const prompt = `A reminder app asked: "${writtenQuestion(ring)}" Now it is ${clock.format(Date.now())}. The user answers in Hindi, Hinglish or English. ${ring.mood === "checking" ? "Yes means done. No means later." : ring.person ? "Yes alone means call." : "Yes alone means going."}`;
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt }, { role: "user", content: said }], [UNDERSTAND], undefined, "understand");
  const { kind, minutes } = z.object({ kind: z.enum([...KINDS, "unclear"]).catch("unclear"), minutes: z.number().catch(0) }).parse(move?.args);
  if (kind === "unclear") return null;
  return kind === "later" ? { kind, minutes: minutes >= 1 ? Math.min(MAX_SNOOZE, Math.round(minutes)) : undefined } : { kind };
}

const WRITE = defineTool("write", "Write the message.", { message: { type: "string", description: "The message itself, in casual Hinglish in English letters, 1 to 2 short sentences, the way someone texts a person close to them." } });

/** A short message to send instead of calling. */
export async function writeMessage({ person, title, details }: Ring): Promise<string> {
  const prompt = `The user meant to call someone now, but will send a WhatsApp message instead. Write it for them, from the user to that person.
Use only what the reminder says. Never invent news, plans, reasons, promises or a time, and don't mention the call or the reminder. If the reminder has no topic, only ask warmly how they are. Avoid words that show whether the user is a man or a woman, such as "raha tha" or "karungi". No emoji, no signature. Examples: "Mumma, Diwali ki tickets ka kya socha?" "Papa, kaise ho aap? Sab theek?" "Rohit, physics ke notes bhej dena please."`;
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
