import { z } from "zod";
import type { Facts } from "./facts";
import type { Offer } from "./offers";
import type { GoalContext } from "./savings";

export const verdictSchema = z.enum(["buy", "switch", "wait", "skip"]);
export type Verdict = z.infer<typeof verdictSchema>;

export type Decision = {
  verdict: Verdict;
  /** Prism's probability for the chosen verdict, from 0 to 1. */
  confidence: number;
  line: string;
  sameForLess: Offer | null;
  alternative: Offer | null;
};

const CRITERIA: Record<Verdict, string> = {
  buy: "The product meets a real, regular need, and no clearly better deal is known",
  switch: "The need is real, but one of the listed offers is clearly cheaper or suits it better",
  wait: "The need is not urgent, and the current one still works or a better price is likely soon",
  skip: "The shopper already owns something that does the job, or will rarely use it",
};

/** "Switch" is only possible when there is a real offer to switch to. */
export function verdictCriteria(hasBetterOffer: boolean): Partial<Record<Verdict, string>> {
  const { switch: switchTo, ...rest } = CRITERIA;
  return hasBetterOffer ? { ...rest, switch: switchTo } : rest;
}

export const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`;

/** How much less an offer costs than the quoted price, or null when it doesn't. */
export function savingOn(offer: Offer | null, quotedPrice: number | null): number | null {
  const saving = offer && quotedPrice ? Math.round(quotedPrice - offer.priceInr) : 0;
  return saving > 0 ? saving : null;
}

function describeOffer(label: string, offer: Offer | null, quotedPrice: number | null): string {
  if (!offer) return `${label}: none found.`;
  const saving = savingOn(offer, quotedPrice);
  return `${label}: ${offer.title} for ${rupees(offer.priceInr)} at ${offer.store}.${saving ? ` That saves ${rupees(saving)}.` : ""}`;
}

export const leftToSave = ({ targetInr, savedInr }: GoalContext) => Math.max(0, targetInr - savedInr);

/** A goal should never talk someone out of a thing they need. */
const describeGoal = (goal: GoalContext) =>
  `They are saving for "${goal.name}": ${rupees(goal.savedInr)} of ${rupees(goal.targetInr)} saved, ${rupees(leftToSave(goal))} to go. `
  + "Mention this goal by name if the advice saves them money. It is no reason to refuse something they really need.";

export function describeCase(
  facts: Facts, sameForLess: Offer | null, alternative: Offer | null, werePricesChecked: boolean, goal: GoalContext | null = null,
): string {
  return [
    `Wants: ${facts.product ?? "not stated"}.`,
    `Buying from: ${facts.store ?? "not stated"}.`,
    `Quoted price: ${facts.priceInr ? rupees(facts.priceInr) : "not stated"}.`,
    ...(facts.extraInr ? [facts.priceInr
      ? `They would pay ${rupees(facts.priceInr + facts.extraInr)} in total. That already includes ${rupees(facts.extraInr)} for things like delivery or handling.`
      : `Charges on top of the price: ${rupees(facts.extraInr)}, such as delivery or handling.`] : []),
    `Use: ${facts.use ?? "not stated"}.`,
    `Already owns: ${facts.owns ?? "not stated"}.`,
    `Urgency: ${facts.urgency ?? "not stated"}.`,
    ...(werePricesChecked
      ? [describeOffer("Same model for less", sameForLess, facts.priceInr), describeOffer("Cheaper well-rated alternative", alternative, facts.priceInr)]
      : ["Other prices were NOT checked. Do not say whether a cheaper or better option exists."]),
    ...(goal ? [describeGoal(goal)] : []),
  ].join("\n");
}

/** The model sometimes repeats the label it was given, as in "SWITCH. Le lo". Only capitals count, so "Wait, bhai" stays. */
export const withoutLabel = (line: string) => line.replace(/^\W*(?:BUY|SWITCH|WAIT|SKIP)\b[\s.:!,–—*-]*/, "").trim();

/** Rewrites digits from Indian scripts, such as ४५००, as 0-9. Each script lists its digits in order. */
const toAsciiDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0)!;
    // Indian digit blocks all start at a code ending in 6 (hex), such as U+0966.
    return code < 128 ? digit : String((code - 0x66) & 0x0f);
  });

/** Every amount in the text must be one we were given or fetched. The model may not invent prices. */
export function onlyKnownPrices(text: string, known: ReadonlyArray<number | null | undefined>): boolean {
  const allowed = new Set(known.filter((n): n is number => typeof n === "number").map(Math.round));
  const amounts = toAsciiDigits(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return amounts
    .map((amount) => Math.round(Number(amount.replaceAll(",", ""))))
    .filter((amount) => amount >= 100)
    .every((amount) => allowed.has(amount));
}

const SAVING_CLAIMS = [
  /(\d[\d,]*)\s*(?:rupaye|rupees|rs\.?|रुपये|रुपए)?\s*(?:ki\s+|की\s+)?(?:kam|bach|sast|less|cheaper|off|कम|बच|सस्त)/giu,
  /(?:sav(?:e|es|ing)|bacha(?:o|oge)|bach(?:enge|ega))\s+(?:you\s+|of\s+|about\s+)?(?:₹|rs\.?)?\s*(\d[\d,]*)/giu,
  /(\d+)\s*(?:%|percent|प्रतिशत)/giu,
];

/** "₹1,199 kam hai" uses a real price but a false saving, so amounts said to be saved are checked separately. */
export function onlyRealSavings(text: string, savings: ReadonlyArray<number | null>): boolean {
  const ascii = toAsciiDigits(text);
  return SAVING_CLAIMS.flatMap((claim) => [...ascii.matchAll(claim)])
    .every(([, amount]) => savings.includes(Number(amount.replaceAll(",", ""))));
}
