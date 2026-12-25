import { z } from "zod";
import type { Facts } from "./facts";
import type { Offer } from "./offers";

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

const describeOffer = (label: string, offer: Offer | null) =>
  offer ? `${label}: ${offer.title} for ${rupees(offer.priceInr)} at ${offer.store}.` : `${label}: none found.`;

export function describeCase(
  facts: Facts, sameForLess: Offer | null, alternative: Offer | null, werePricesChecked: boolean,
): string {
  return [
    `Wants: ${facts.product ?? "not stated"}.`,
    `Buying from: ${facts.store ?? "not stated"}.`,
    `Quoted price: ${facts.priceInr ? rupees(facts.priceInr) : "not stated"}.`,
    ...(facts.extraInr ? [`Charges on top of that price: ${rupees(facts.extraInr)}, such as delivery or handling.`] : []),
    `Use: ${facts.use ?? "not stated"}.`,
    `Already owns: ${facts.owns ?? "not stated"}.`,
    `Urgency: ${facts.urgency ?? "not stated"}.`,
    ...(werePricesChecked
      ? [describeOffer("Same model for less", sameForLess), describeOffer("Cheaper well-rated alternative", alternative)]
      : ["Other prices were NOT checked. Do not say whether a cheaper or better option exists."]),
  ].join("\n");
}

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
