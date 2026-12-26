import { z } from "zod";

const URL_DECIDE = "https://api.sarvam.ai/v2/systemone";
/** Answers a question with a probability for each option, and writes nothing itself. */
const DECIDE_MODEL = "sarvam-prism";
/** It usually answers in a tenth of a second. Whoever asks has a safe way to go on without it. */
const TIMEOUT_MS = 4000;
/** In our own 52 replies in nine languages, every yes was above this and nothing else was. */
const SURE_OF_REPLY = 0.75;
const MAX_REPLY = 400;

const chosen = z.object({ choice: z.string(), probabilities: z.record(z.string(), z.number()) });

/** Asks one question about what it is shown. Null if there is no answer, so nothing is ever guessed. */
async function decide<T>(state: object, question: object, shape: z.ZodType<T>, signal?: AbortSignal): Promise<T | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return null;
  try {
    const response = await fetch(URL_DECIDE, {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: DECIDE_MODEL, state, questions: { it: question } }),
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
    if (!response.ok) throw new Error(`Sarvam returned ${response.status}`);
    return z.object({ answers: z.object({ it: shape }) }).parse(await response.json()).answers.it as T;
  } catch (cause) {
    signal?.throwIfAborted();
    console.warn("No decision:", (cause as Error).message);
    return null;
  }
}

/** What a reply in anybody's own words means. Null unless it is clearly a yes or a no. */
export async function meaningOf(question: string, reply: string, isStep = false): Promise<"yes" | "no" | null> {
  const found = await decide({ question, reply: reply.slice(0, MAX_REPLY) }, {
    type: "choice",
    instructions: "An assistant asked the user this question. What does the user's reply mean? It can be in any Indian language or English, in any script.",
    criteria: {
      yes: isStep ? "The user has done the step, or says to carry on." : "Permission to do exactly what was asked, with nothing changed.",
      no: "A refusal, stop, wait or not now.",
      change: "The user wants something about it to be different first.",
      unclear: "No answer to the question, a question back, a new request, talk meant for somebody else, or doubt.",
    },
  }, chosen);
  if (!found || (found.choice !== "yes" && found.choice !== "no")) return null;
  return (found.probabilities[found.choice] ?? 0) >= SURE_OF_REPLY ? found.choice : null;
}

/** True only if a message clearly leaves an open question behind, such as a new job sent in the meantime. */
export async function isSomethingElse(question: string, message: string): Promise<boolean> {
  const found = await decide({ question, message: message.slice(0, MAX_REPLY) }, {
    type: "choice",
    instructions: "An assistant works for the user and asked them this question. Then the user sent this message. Does it answer the question? It can be in any Indian language or English, in any script.",
    criteria: {
      answer: "It answers the question in any way: a name, a number, a choice, a detail, 'anything', 'you decide', 'I don't know', 'skip it', or a correction of what was asked.",
      other: "It gives the assistant other work to do, or asks about something else, and the question is still open after it.",
    },
  }, chosen);
  return found?.choice === "other" && (found.probabilities.other ?? 0) >= SURE_OF_REPLY;
}
