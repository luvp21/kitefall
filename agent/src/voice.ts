import { z } from "zod";
import { type Language, isWrittenIn, languageOf, spokenRules, withoutDashes } from "./language.ts";
import { isReady, readyWords } from "./left-to.ts";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";
import { playSound } from "./system.ts";
import type { Task } from "./tasks.ts";

const URL_SPEAK = "https://api.sarvam.ai/text-to-speech";
const MODEL = "bulbul:v4-flash";
const MAX_LINE = 400;
const HINDI_VOICE = "shubh_enhi_companion";
/** One voice for each language, picked from the ones Bulbul v4 has for it. */
const VOICES: Record<Language, readonly [code: string, speaker: string]> = {
  English: ["en-IN", HINDI_VOICE], Hinglish: ["hi-IN", HINDI_VOICE], Marathi: ["mr-IN", "ishita_mr_conversational"],
  Tamil: ["ta-IN", "arun_ta_customer"], Telugu: ["te-IN", "charan_te_companion"], Kannada: ["kn-IN", "darshan_kn_customer"], Malayalam: ["ml-IN", "midhun_ml_companion"],
  Bengali: ["bn-IN", "roopa_bn_conversational"], Gujarati: ["gu-IN", "pooja_gu_conversational"], Punjabi: ["pa-IN", "anand_pa_customer"], Odia: ["od-IN", "niranjan_or_companion"],
};

const SAY = defineTool("say", "Say this out loud to the user.", { line: { type: "string", description: "One or two short sentences, at most 30 words." } });
const NO_SYMBOLS = "No emoji, links, phone numbers, file names or symbols.";
const EXAMPLES: Partial<Record<Language, string>> = {
  English: '"Three jobs are done. The form is ready and just needs your yes." After a long delay: "The thing you had been putting off for three weeks is done."',
  Hinglish: '"तीन काम हो गए। Form तैयार है, बस तुम्हारी हाँ चाहिए।" After a long delay: "तीन हफ़्ते से जो टल रहा था, वो हो गया।"',
};
const report = (language: Language) => `You are the voice of Kitefall, an agent that does the user's pending work on their laptop. Tell them how it went, like a friend.
${spokenRules(language)} ${NO_SYMBOLS}
Start with the counts you are given, exactly. If something needs their yes, say which job in a few words. It is you who does it then, so never tell them to do it. If there is only one job, give its result instead of a count.
If they had put something off for a long time and it is done now, say so with warmth. Never scold them for putting things off. If one small step is left to them, end with it, and never call that job done: a letter that is written is not sent.
Say only what the facts say.${EXAMPLES[language] ? ` Examples: ${EXAMPLES[language]}` : ""}`;

const spokenStatus = (task: Task) => (isReady(task) ? "ready" as const : task.status);
const count = (tasks: readonly Task[], status: ReturnType<typeof spokenStatus>) => tasks.filter((task) => spokenStatus(task) === status).length;
const COUNTED = [["done", "Done"], ["ready", "Ready, but not over until the user does the last step"], ["waiting", "Need the user"], ["failed", "Could not be finished"]] as const;
const factsOf = (all: readonly Task[], news: readonly Task[]) => [
  // Only what there is, or it says out loud that nothing else is needed.
  [`Jobs in all: ${all.length}.`, ...COUNTED.map(([status, words]) => [words, count(all, status)] as const).filter(([, number]) => number > 0).map(([words, number]) => `${words}: ${number}.`)].join(" "),
  ...news.map((task) => ({ ...task, status: isReady(task) ? readyWords(task).long : task.status })).map(({ title, status, question, result, putOffDays }) => `- ${title}: ${status}. ${question ? `${question.kind === "approve" ? "You are going to do this yourself, and only need their yes" : "You ask them"}: ${question.text}` : result?.summary ?? ""}${putOffDays > 0 ? ` The user had put it off for ${putOffDays} days.` : ""}${result?.yourStep ? ` The user still has to do this, about ${result.yourStep.minutes} minutes: ${result.yourStep.text}` : ""}`),
].join("\n");

/** Longer than anyone wants to listen to, or the notes themselves instead of words to a person. */
const LONGEST_SPOKEN = 260;
export const isReadOut = (line: string) => line.length > LONGEST_SPOKEN || /\b(the user|jobs in all|need the user)\b/i.test(line);
const OWN_WORDS = 'Those are only notes. Tell the person themselves, with "you", in at most two short sentences: what is done, and the one thing left to do.';

/** The model sometimes forgets the script, and Bulbul can't read the line then, so it is asked once more. */
async function writeLine(prompt: string, facts: string, language: Language): Promise<string> {
  const ask = async (extra: string) => {
    const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt }, { role: "user", content: facts + extra }], [SAY], undefined, "say");
    return withoutDashes(z.object({ line: z.string().trim().min(1) }).parse(move?.args).line).slice(0, MAX_LINE);
  };
  const line = await ask("");
  return isWrittenIn(language, line) ? line : ask(`\n\n${spokenRules(language)}`);
}

/** Fixed lines exist in English and Hinglish only, and jobs may be named in English letters. Both are put into words that can be spoken. */
export async function forSpeaking(line: string, language: Language): Promise<string> {
  if (isWrittenIn(language, line)) return line;
  return writeLine(`Rewrite the line so it can be read out loud. ${spokenRules(language)} ${NO_SYMBOLS} Keep its meaning and add nothing.${language === "Hinglish" ? ' Example: "Email draft open karo" becomes "Email का draft खोल लो".' : ""}`, line, language);
}

/** Turns notes into something a friend would say. If the notes themselves come back, it is asked once more. */
async function sayFrom(prompt: string, notes: string, language: Language): Promise<string> {
  const line = await writeLine(prompt, notes, language);
  return isReadOut(line) ? writeLine(prompt, `${notes}\n\n${OWN_WORDS}`, language) : line;
}

/** Puts how it went into words. The counts come from the tasks themselves, not from the model. */
export async function composeLine(all: readonly Task[], news: readonly Task[], language: Language): Promise<string> {
  return sayFrom(report(language), factsOf(all, news), language);
}

const nudge = (language: Language) => `You are the voice of Kitefall. The hard part of these jobs is done, and only small steps are left for the user. Nudge them like a kind friend to do just the first one now.
${spokenRules(language)} ${NO_SYMBOLS} Never scold. Say how few minutes it takes if you know, and mention a last date if it is near.
Today is ${new Date().toDateString()}`;

/** One small push towards the first thing on the list, not a reading of the whole list. */
export async function composeReminder(open: readonly Task[], language: Language): Promise<string> {
  const facts = open.map(({ title, due, question, result }) => `- ${title}: ${question ? `waiting for their answer: ${question.text}` : `${result?.yourStep?.text} (${result?.yourStep?.minutes} min)`}${due ? `, last date ${due}` : ""}`).join("\n");
  return sayFrom(nudge(language), `${open.length} left:\n${facts}`, language);
}

/** Reads a line out with Bulbul, in the voice for its language, and returns the recording. */
export async function speak(line: string, codec: "wav" | "mp3"): Promise<Buffer> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const [code, speaker] = VOICES[languageOf(line)];
  const response = await fetch(URL_SPEAK, {
    method: "POST", headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text: line, language_code: code, model: MODEL, speaker, output_audio_codec: codec }), signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Sarvam could not speak it (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return Buffer.from(z.object({ audios: z.array(z.string()).min(1) }).parse(await response.json()).audios[0], "base64");
}

/** Plays recordings on this laptop's speakers, one after another. */
export function createSpeaker() {
  let turn: Promise<void> = Promise.resolve();
  let hush: AbortController | null = null;
  async function playNow(wav: Buffer) {
    const now = new AbortController();
    hush = now;
    await playSound(wav, now.signal).catch((cause) => console.error("The speakers could not be used:", cause.message));
    hush = null;
  }
  return {
    play: (wav: Buffer, isStillWanted: () => boolean) => (turn = turn.then(() => (isStillWanted() ? playNow(wav) : undefined))),
    hush: () => hush?.abort(),
  };
}
