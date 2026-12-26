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
/** Written in the script the voice needs. Other languages go by the rules alone. */
const EXAMPLES: Partial<Record<Language, { counts: string; isAsking: string; wasPutOff: string; one: string }>> = {
  English: { one: "Your coffee is in the cart.", counts: "Three jobs are done.", isAsking: "The form is ready and just needs your yes.", wasPutOff: "The thing you had been putting off for three weeks is done." },
  Hinglish: { one: "Coffee cart में है।", counts: "तीन काम हो गए।", isAsking: "Form तैयार है, बस तुम्हारी हाँ चाहिए।", wasPutOff: "तीन हफ़्ते से जो टल रहा था, वो हो गया।" },
};

type Told = { isOnly: boolean; isAsking: boolean; wasPutOff: boolean; hasStepLeft: boolean; /** Another result is told around the same time. */ isNearOther: boolean };
/** Only the rules that fit what happened. A rule that doesn't fit turns up in the line as if it had happened. */
function report(language: Language, { isOnly, isAsking, wasPutOff, hasStepLeft, isNearOther }: Told): string {
  const example = EXAMPLES[language];
  return [
    "You are the voice of Kitefall, an agent that does the user's pending work on their laptop. Tell them how it went, like a friend.",
    `${spokenRules(language)} ${NO_SYMBOLS}`,
    isOnly ? "This is about one job. Give its result, without a count." : "Start with the counts you are given, exactly.",
    isNearOther && "Start with the thing it was about, such as the coffee, the slides or the letter, as other news comes at the same time. Never speak of that other news, and don't number the jobs.",
    isAsking && "If something needs their yes, say which job in a few words. It is you who does it then, so never tell them to do it.",
    wasPutOff && "They had put something off for a long time and it is done now. Say so with warmth, and never scold them.",
    hasStepLeft ? "One small step is left to them. End with it, and never call that job done: a letter that is written is not sent." : !isAsking && "Nothing is left for them to do, so don't tell them to do or check anything.",
    "Say only what the facts say.",
    example && `Examples: ${[isOnly ? example.one : example.counts, isAsking && example.isAsking, wasPutOff && example.wasPutOff].filter(Boolean).map((line) => `"${line}"`).join(" ")}`,
  ].filter(Boolean).join("\n");
}

const spokenStatus = (task: Task) => (isReady(task) ? "ready" as const : task.status);
const count = (tasks: readonly Task[], status: ReturnType<typeof spokenStatus>) => tasks.filter((task) => spokenStatus(task) === status).length;
const COUNTED = [["done", "Done"], ["ready", "Ready, but not over until the user does the last step"], ["waiting", "Need the user"], ["failed", "Could not be finished"]] as const;
const factsOf = (all: readonly Task[], news: readonly Task[]) => [
  // Only what there is, or it says out loud that nothing else is needed.
  all.length > 1 && [`Jobs in all: ${all.length}.`, ...COUNTED.map(([status, words]) => [words, count(all, status)] as const).filter(([, number]) => number > 0).map(([words, number]) => `${words}: ${number}.`)].join(" "),
  ...news.map((task) => ({ ...task, status: isReady(task) ? readyWords(task).long : task.status })).map(({ title, status, question, result, putOffDays }) => `- ${title}: ${status}. ${question ? `${question.kind === "approve" ? "You are going to do this yourself, and only need their yes" : "You ask them"}: ${question.text}` : result?.summary ?? ""}${putOffDays > 0 ? ` The user had put it off for ${putOffDays} days.` : ""}${result?.yourStep ? ` The user still has to do this, about ${result.yourStep.minutes} minutes: ${result.yourStep.text}` : ""}`),
].filter(Boolean).join("\n");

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

/** Puts how it went into words. The counts come from the tasks themselves, not from the model. `isAlone` is false if another result is told around the same time. */
export async function composeLine(all: readonly Task[], news: readonly Task[], language: Language, isAlone = true): Promise<string> {
  return sayFrom(report(language, {
    isOnly: all.length === 1, isAsking: news.some(({ question }) => question !== null), isNearOther: !isAlone,
    wasPutOff: news.some(({ putOffDays }) => putOffDays > 0), hasStepLeft: news.some(({ result }) => Boolean(result?.yourStep)),
  }), factsOf(all, news), language);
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

/** Without a breath in between, two results sound like one. */
const PAUSE_MS = 1200;
/** Plays recordings on this laptop's speakers, one after another. */
export function createSpeaker({ play = playSound, pauseMs = PAUSE_MS }: { play?: typeof playSound; pauseMs?: number } = {}) {
  let turn: Promise<void> = Promise.resolve();
  let endedAt = -Infinity;
  let hush: AbortController | null = null;
  async function playNow(wav: Buffer) {
    const now = new AbortController();
    hush = now;
    await play(wav, now.signal).catch((cause) => console.error("The speakers could not be used:", cause.message));
    hush = null;
    endedAt = Date.now();
  }
  return {
    play: (wav: Buffer, isStillWanted: () => boolean) => (turn = turn.then(async () => {
      await new Promise((done) => setTimeout(done, Math.max(0, endedAt + pauseMs - Date.now())));
      if (isStillWanted()) await playNow(wav);
    })),
    hush: () => hush?.abort(),
  };
}
