import "server-only";
import { type Facts, type Question, mergeFacts, parseFacts } from "./facts";
import type { GoalContext } from "./savings";
import { isHinglish, replyLanguage } from "./language";
import { type Offer, betterValue, sameModelForLess } from "./offers";
import { type ChatMessage, callTool, chat, decide, synthesize } from "./sarvam";
import {
  type Decision, type Verdict, describeCase, leftToSave, onlyKnownPrices, onlyRealSavings, rupees, savingOn, verdictCriteria, verdictSchema, withoutLabel,
} from "./verdict";

const EXTRACT_PROMPT = `You record purchase facts from a shopper's chat in Hindi, Hinglish or English.
Write values in English. Read each answer together with the question before it.
Call save_facts with only what the shopper stated. Omit every field they did not state. Never guess.
The words may come from speech recognition. Fix a brand or model that was clearly misheard: "वो 8 Airpods 141" is "boAt Airdopes 141".`;

const FACTS_TOOL = {
  name: "save_facts",
  description: "Save only facts the shopper actually stated.",
  parameters: {
    type: "object",
    properties: {
      product: { type: "string", description: "Product wanted, with brand and model if said" },
      store: { type: "string", description: "Shop or app the shopper is buying from" },
      price_inr: { type: "number", description: "Price the shopper was quoted, in rupees. Not their budget." },
      use: { type: "string", description: "What they will use it for and how often, such as 'two trips a year'" },
      owns: { type: "string", description: "What they already own that does this job, and its condition, or 'nothing'" },
      urgency: { type: "string", description: "How soon they need it" },
    },
  },
};

const VOICE = `You are Bada Bhai: a warm, witty, money-wise Indian elder brother helping someone decide on a purchase.
At most 2 short sentences. Speak naturally. No lists, no emojis, no insults. You are a brother, so never say "beta".
Never state a price, discount, feature or fact you were not given.`;

const voiceFor = (messages: ChatMessage[]) => `${VOICE}\nWrite only in ${replyLanguage(messages)}.`;

const ASK: Record<Question, string> = {
  product: "what they want to buy",
  price: "what price they are seeing right now",
  use: "what they will use it for and how often",
  owns: "whether they already own something that does this job",
  urgency: "how soon they really need it",
};

/** The opposite of what Bada Bhai is for. */
const WITHOUT_THINKING = /bina\s+(kuch\s+|zyada\s+)?soche|बिना\s+(कुछ\s+|ज़्यादा\s+|ज्यादा\s+)?सोचे|without (even )?thinking/i;

const TONE: Record<Verdict, string> = {
  buy: "Your final decision is BUY. Tell them clearly to go ahead, and give one reason it makes sense for them. Do not call it expensive or tell them to think again. They did think it through with you, so never say to buy without thinking.",
  switch: "Your final decision is SWITCH. Tell them to pick the better offer instead, naming its price and store.",
  wait: "Your final decision is WAIT. Tell them not to buy it yet, and why.",
  skip: "Your final decision is SKIP. Tell them to drop it, kindly but honestly, and why.",
};

export async function readFacts(messages: ChatMessage[], known: Facts): Promise<Facts> {
  return mergeFacts(known, parseFacts(await callTool(EXTRACT_PROMPT, messages, FACTS_TOOL)));
}

export async function ask(question: Question, messages: ChatMessage[]): Promise<string> {
  return chat(`${voiceFor(messages)}\nReact briefly to what they said, then ask exactly this one thing: ${ASK[question]}. Do not give a verdict yet.`, messages);
}

function fallbackLine(verdict: Verdict, better: Offer | null): string {
  if (verdict === "switch" && better) return `Ye mat lo. ${better.store} pe ${rupees(better.priceInr)} mein better option hai.`;
  const lines = {
    buy: "Kaam ki cheez hai, le lo.",
    switch: "Isse better option mil sakta hai.",
    wait: "Thoda ruk jao, abhi jaldi nahi hai.",
    skip: "Iski zaroorat nahi lag rahi, chhod do.",
  };
  return lines[verdict];
}

/** Pass null for offers when prices could not be checked, which is different from finding none. */
export async function giveVerdict(messages: ChatMessage[], facts: Facts, offers: Offer[] | null, goal: GoalContext | null): Promise<Decision> {
  const sameForLess = sameModelForLess(offers ?? [], facts.priceInr, facts.store);
  const alternative = betterValue(offers ?? [], sameForLess?.priceInr ?? facts.priceInr);
  const better = sameForLess ?? alternative;
  const caseFor = (known: GoalContext | null) => describeCase(facts, sameForLess, alternative, offers !== null, known);

  const { choice, confidence } = await decide(
    caseFor(goal),
    "As a money-wise elder brother, what is the best advice for this shopper?",
    verdictCriteria(better !== null),
  );
  const verdict = verdictSchema.parse(choice);
  // Buying saves nothing, so he doesn't bring up the goal then.
  const line = withoutLabel(await chat(`${voiceFor(messages)}\n${TONE[verdict]} The conversation ends here, so ask nothing.\n\nWhat you know:\n${caseFor(verdict === "buy" ? null : goal)}`, messages));
  const totalPrice = facts.priceInr && facts.extraInr ? facts.priceInr + facts.extraInr : null;
  const knownPrices = [facts.priceInr, facts.extraInr, totalPrice, sameForLess?.priceInr, alternative?.priceInr];
  const goalAmounts = goal ? [goal.targetInr, goal.savedInr, leftToSave(goal)] : [];
  const savings = [savingOn(sameForLess, facts.priceInr), savingOn(alternative, facts.priceInr)];
  // Numbers inside product names, such as "Airdopes 141", are fine to repeat.
  const nameNumbers = `${facts.product} ${sameForLess?.title} ${alternative?.title}`.match(/\d+/g)?.map(Number) ?? [];
  const isUsable = line !== "" && !line.includes("?") && !WITHOUT_THINKING.test(line)
    && onlyKnownPrices(line, [...knownPrices, ...savings, ...goalAmounts, ...nameNumbers]) && onlyRealSavings(line, savings);
  return { verdict, confidence, sameForLess, alternative, line: isUsable ? line : fallbackLine(verdict, better) };
}

const SPOKEN_PROMPT = `Rewrite this Hinglish so Hindi words are in Devanagari script.
Keep English words, brand names and numbers exactly as they are. Change nothing else. Output only the rewritten text.`;

/** Speaks a reply. Hinglish is first put in Devanagari, which Bulbul pronounces better. */
export async function speak(text: string): Promise<string> {
  const isLatinHindi = isHinglish(text);
  const spoken = isLatinHindi ? await chat(SPOKEN_PROMPT, [{ role: "user", content: text }]) : text;
  return synthesize(spoken, isLatinHindi || /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN");
}
