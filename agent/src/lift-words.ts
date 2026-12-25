import { z } from "zod";
import type { Help, Lift, Move } from "./lift.ts";
import { type Language, spokenRules } from "./language.ts";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

const MAX_MOVES = 4;
const MAX_MINUTES = 10;
const PAUSE = { least: 5, usual: 15, most: 180 };
const NO_SYMBOLS = "No emoji, symbols, links or phone numbers.";
const speech = (language: Language) => `${spokenRules(language)} ${NO_SYMBOLS}`;
const moveIn = (language: Language) => ({
  type: "object", required: ["text", "say", "minutes"],
  properties: {
    text: { type: "string", description: `The move, at most 20 words, starting with what to do. In ${language}${language === "Hinglish" ? ", always in English letters, never in Devanagari" : ""}.` },
    say: { type: "string", description: `The same move said out loud by a calm friend, at most 20 words. ${speech(language)}` },
    minutes: { type: "number", description: "How many minutes it takes, 1 to 10." },
  },
});
const RULES = `A move is something a person physically does and can see is finished: open, write one line, dial, pick up. Never "think about", "plan", "try", "focus" or "make sure".
The first move must be so small that it feels silly to refuse, about 1 minute. Use only facts you were given. Never invent names, numbers, papers or dates.`;

const cutIn = (language: Language) => defineTool("cut", "Give the moves in order.", { moves: { type: "array", items: moveIn(language), description: "2 to 4 moves that finish the job, or its first real piece if it is big. Fewer is better." } });
const CUT_PROMPT = `Someone keeps putting a job off. Cut it into tiny moves so that starting is easy.\n${RULES}`;

const KINDS = ["done", "going", "smaller", "hand_over", "pause"] as const;
const helpIn = (language: Language) => defineTool("help", "Help them past what is in the way.", {
  kind: { type: "string", enum: KINDS, description: "done: this move is finished. going: they are doing it and need nothing. smaller: it feels big, unclear, boring, awkward or scary, or they don't feel like it. hand_over: they ask you to do it, or say they can't. pause: they need a break or can't do it right now, such as food, pain, feeling low, someone calling, or not the right time." },
  line: { type: "string", description: `What you say back, at most 25 words. ${speech(language)} For smaller: one kind sentence only, as the new move is said right after it. For hand_over: say Kitefall takes it from here. For pause: say it's fine and that you will bring it up again.` },
  moves: { type: "array", items: moveIn(language), description: "For smaller: 1 or 2 moves that replace the current one. If they don't know what to say or write, the text must hold the words themselves in quotes, ready to copy, such as: Write: \"Hello, I am applying for the internship. My resume is attached.\" If they are nervous, make it something nobody else sees yet. Otherwise empty." },
  job: { type: "string", description: "For hand_over: the job as one complete request, in their words. Otherwise empty." },
  minutes: { type: "number", description: "For pause: after how many minutes to come back, 5 to 180. Otherwise 0." },
});
const helpPrompt = (language: Language) => `You help someone do a job they keep putting off. They are stuck on one tiny move and told you why. Take them at their word. Kitefall works on a laptop. It can't phone, visit, sign or pay. If they ask you to do one of those, answer with smaller: say honestly that you can't, and give the exact words to say.
Never scold, joke at their cost, push guilt, compare them with anyone or praise too much. Speak like a calm friend. ${spokenRules(language)}${language === "Hinglish" ? ' You are a man: "करता हूँ".' : ""}
Examples: "I don't know what to write" is smaller. "mann nahi kar raha" (I don't feel like it) is smaller. "I'm scared to send it" is smaller. "it's so boring, you do it" is hand_over. "mujhse nahi hoga" (I can't do this) is hand_over. "my head hurts" is pause. "khana kha ke karta hoon" (after I eat) is pause. "done" is done. "kar raha hoon" (I'm on it) is going.\n${RULES}`;

const move = z.object({ text: z.string().trim().min(1).max(200), say: z.string().trim().min(1).max(300), minutes: z.number().catch(2) })
  .transform((given): Move => ({ ...given, minutes: Math.min(MAX_MINUTES, Math.max(1, Math.round(given.minutes))) }));
const cutReply = z.object({ moves: z.array(move).min(1).transform((moves) => moves.slice(0, MAX_MOVES)) });
const helpReply = z.object({ kind: z.enum(KINDS), line: z.string().trim().min(1).max(400), moves: z.array(move).catch([]), job: z.string().catch(""), minutes: z.number().catch(0) });

export async function cut(goal: string, language: Language): Promise<Move[]> {
  const { move: made } = await nextMove(TALK_MODEL, [{ role: "system", content: CUT_PROMPT }, { role: "user", content: `The job: ${goal}` }], [cutIn(language)], undefined, "cut");
  return cutReply.parse(made?.args).moves;
}

export async function help({ goal, moves, at, language }: Lift, trouble: string): Promise<Help> {
  const facts = `The job: ${goal}\nThe move they are stuck on: ${moves[at].text}\nThey said: ${trouble}`;
  const { move: made } = await nextMove(TALK_MODEL, [{ role: "system", content: helpPrompt(language) }, { role: "user", content: facts }], [helpIn(language)], undefined, "help");
  const { kind, line, moves: smaller, job, minutes } = helpReply.parse(made?.args);
  if (kind === "hand_over") return { kind, line, job: job.trim() || goal };
  if (kind === "pause") return { kind, line, minutes: minutes < PAUSE.least ? PAUSE.usual : Math.min(PAUSE.most, Math.round(minutes)) };
  if (kind === "smaller" && smaller.length > 0) return { kind, line, moves: smaller.slice(0, 2) };
  return { kind: kind === "done" ? "done" : "going", line };
}

const STUCK = [
  "(?:start|shuru|शुरू|स्टार्ट)\\s+(?:hi\\s+|ही\\s+)?(?:nahi|nahin|नहीं)\\s+(?:ho|kar|हो|कर)\\s*(?:pa|पा)?\\s*(?:raha|rahi|रहा|रही)(?:\\s+(?:hai|hoon|hun|है|हूँ))?",
  "(?:shuru|start|शुरू|स्टार्ट)\\s+(?:karwao|karwa\\s+do|karao|करवाओ|करवा\\s+दो|कराओ)",
  "(?:get\\s+me\\s+started(?:\\s+(?:on|with))?|help\\s+me\\s+start|i\\s+can'?t\\s+(?:get\\s+)?start(?:ed)?)",
].join("|");
const EDGE = new RegExp(`^\\s*(?:${STUCK})(?=$|[\\s,.!।:])|(?:^|[\\s,.!।:])(?:${STUCK})[\\s.!।]*$`, "iu");
const LONGEST_CALL = 160;
const FILLER = /^(?:bas|but|par|pe|मगर|पर|बस)\s+|\s+(?:bas|but|par|पर|बस)$/giu;
/** "Resume bhejna hai, shuru nahi ho raha" asks for a push, not for the job to be done. Null for everything else. */
export function readStuck(text: string): { goal: string } | null {
  if (text.length > LONGEST_CALL || !EDGE.test(text)) return null;
  return { goal: text.replace(EDGE, " ").replace(/^[\s,.!।:]+|[\s,.!।:]+$/gu, "").replace(FILLER, "").trim() };
}
