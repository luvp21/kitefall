import { spawn } from "node:child_process";
import { z } from "zod";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";
import type { Task } from "./tasks.ts";

const URL_SPEAK = "https://api.sarvam.ai/text-to-speech";
const MODEL = "bulbul:v4-flash";
const VOICE = "shubh_enhi_companion";
const MAX_LINE = 400;

const SAY = defineTool("say", "Say this out loud to the user.", {
  line: { type: "string", description: "One or two short sentences, at most 30 words. Hindi words in Devanagari, English words in English letters." },
});
const PROMPT = `You are the voice of Kitefall, an agent that does the user's pending work on their laptop. Tell them how it went, like a friend, in casual Hinglish.
Hindi words must be in Devanagari and English words in English letters. No emoji, links, file names or symbols.
Start with the counts you are given, exactly. If something needs their yes, say which job in a few words. If there is only one job, give its result instead of a count.
If they had put something off for a long time and it is done now, say so with warmth, such as "तीन हफ़्ते से जो टल रहा था, वो हो गया". Never scold them for putting things off. If one small step is left to them, end with it.
Say only what the facts say. Example: "तीन काम हो गए। Form तैयार है, बस तुम्हारी हाँ चाहिए।"`;

const count = (tasks: readonly Task[], status: Task["status"]) => tasks.filter((task) => task.status === status).length;
const COUNTED = [["done", "Done"], ["waiting", "Need the user"], ["failed", "Could not be finished"]] as const;
const factsOf = (all: readonly Task[], news: readonly Task[]) => [
  // Only what there is, or it says out loud that nothing else is needed.
  [`Jobs in all: ${all.length}.`, ...COUNTED.map(([status, words]) => [words, count(all, status)] as const).filter(([, number]) => number > 0).map(([words, number]) => `${words}: ${number}.`)].join(" "),
  ...news.map(({ title, status, question, result, putOffDays }) => `- ${title}: ${status}. ${question ? `Asks: ${question.text}` : result?.summary ?? ""}${putOffDays > 0 ? ` They had put it off for ${putOffDays} days.` : ""}${result?.yourStep ? ` Left for them, ${result.yourStep.minutes} min: ${result.yourStep.text}` : ""}`),
].join("\n");

/** Bulbul reads Hindi well only in its own script, and the model sometimes forgets, so it is asked once more. */
async function writeLine(prompt: string, facts: string): Promise<string> {
  const ask = async (extra: string) => {
    const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt }, { role: "user", content: facts + extra }], [SAY], undefined, "say");
    return z.object({ line: z.string().trim().min(1) }).parse(move?.args).line.slice(0, MAX_LINE);
  };
  const line = await ask("");
  return /\p{Script=Devanagari}/u.test(line) ? line : ask("\n\nWrite the Hindi words in Devanagari: बस दो छोटे काम बचे हैं।");
}

/** Bulbul stumbles over Hindi in English letters, so such a line is rewritten before it is spoken. */
export async function forSpeaking(line: string): Promise<string> {
  if (/\p{Script=Devanagari}/u.test(line)) return line;
  return writeLine("Rewrite the line so it can be read out loud in casual Hinglish. Keep its meaning and add nothing. Hindi words in Devanagari, common English words in English letters. Leave out phone numbers, links and symbols. Example: \"Email draft open karo\" becomes \"Email का draft खोल लो\".", line);
}

/** Puts how it went into words. The counts come from the tasks themselves, not from the model. */
export async function composeLine(all: readonly Task[], news: readonly Task[]): Promise<string> {
  return writeLine(PROMPT, factsOf(all, news));
}

const REMIND = `You are the voice of Kitefall. The hard part of these jobs is done, and only small steps are left for the user. Nudge them like a kind friend, in casual Hinglish, to do just the first one now.
Hindi words must be in Devanagari and English words in English letters. No emoji, links, phone numbers or symbols. Never scold. Say how few minutes it takes if you know, and mention a last date if it is near.
Today is `;

/** One small push towards the first thing on the list, not a reading of the whole list. */
export async function composeReminder(open: readonly Task[]): Promise<string> {
  const facts = open.map(({ title, due, question, result }) => `- ${title}: ${question ? `waiting for their answer: ${question.text}` : `${result?.yourStep?.text} (${result?.yourStep?.minutes} min)`}${due ? `, last date ${due}` : ""}`).join("\n");
  return writeLine(REMIND + new Date().toDateString(), `${open.length} left:\n${facts}`);
}

/** Reads a line out with Bulbul and returns the recording. */
export async function speak(line: string, codec: "wav" | "mp3"): Promise<Buffer> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const response = await fetch(URL_SPEAK, {
    method: "POST", headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text: line, language_code: "hi-IN", model: MODEL, speaker: VOICE, output_audio_codec: codec }), signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Sarvam could not speak it (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return Buffer.from(z.object({ audios: z.array(z.string()).min(1) }).parse(await response.json()).audios[0], "base64");
}

/** Plays recordings on this laptop's speakers, one after another. */
export function createSpeaker() {
  let turn: Promise<void> = Promise.resolve();
  let hush: (() => void) | null = null;
  const playNow = (wav: Buffer) => new Promise<void>((done) => {
    const child = spawn("aplay", ["-q", "-"], { stdio: ["pipe", "ignore", "inherit"] });
    const end = () => { hush = null; done(); };
    hush = () => child.kill();
    child.stdin.on("error", () => { /* It was told to be quiet halfway. */ });
    child.on("error", (cause) => { console.error("The speakers could not be used:", cause.message); end(); });
    child.on("close", end);
    child.stdin.end(wav);
  });
  return {
    play: (wav: Buffer, isStillWanted: () => boolean) => (turn = turn.then(() => (isStillWanted() ? playNow(wav) : undefined))),
    hush: () => hush?.(),
  };
}
