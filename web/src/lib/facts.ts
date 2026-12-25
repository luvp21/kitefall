import { z } from "zod";

const shortText = z.string().trim().max(300).nullable();

export const factsSchema = z.object({
  product: shortText,
  store: shortText,
  priceInr: z.number().positive().max(100_000_000).nullable(),
  use: shortText,
  owns: shortText,
  urgency: shortText,
  /** Paid on top of the item, such as delivery. Only known from a cart screenshot. */
  extraInr: z.number().positive().max(100_000_000).nullable(),
});
export type Facts = z.infer<typeof factsSchema>;

export const questionSchema = z.enum(["product", "price", "use", "owns", "urgency"]);
export type Question = z.infer<typeof questionSchema>;

export const EMPTY_FACTS: Facts = {
  product: null, store: null, priceInr: null, use: null, owns: null, urgency: null, extraInr: null,
};

const MAX_FOLLOW_UPS = 3;
const FOLLOW_UPS: ReadonlyArray<{ question: Question; field: keyof Facts }> = [
  { question: "price", field: "priceInr" },
  { question: "use", field: "use" },
  { question: "owns", field: "owns" },
  { question: "urgency", field: "urgency" },
];
const PLACEHOLDER = /^(unknown|not (stated|specified|mentioned|known|given)|n\/?a|null|none given|)$/i;

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 300);
  return PLACEHOLDER.test(trimmed) ? null : trimmed;
}

/** Turns the model's raw tool arguments into facts, dropping placeholders like "unknown". */
export function parseFacts(raw: Record<string, unknown>): Facts {
  const price = Number(raw.price_inr);
  return {
    product: text(raw.product),
    store: text(raw.store),
    priceInr: Number.isFinite(price) && price > 0 && price <= 100_000_000 ? price : null,
    use: text(raw.use),
    owns: text(raw.owns),
    urgency: text(raw.urgency),
    extraInr: null,
  };
}

/** Newer facts win, but a missing one never erases what we already knew. */
export function mergeFacts(known: Facts, latest: Facts): Facts {
  return {
    product: latest.product ?? known.product,
    store: latest.store ?? known.store,
    priceInr: latest.priceInr ?? known.priceInr,
    use: latest.use ?? known.use,
    owns: latest.owns ?? known.owns,
    urgency: latest.urgency ?? known.urgency,
    extraInr: latest.extraInr ?? known.extraInr,
  };
}

/** The next thing to ask, or null when Bada Bhai knows enough to decide. */
export function nextQuestion(facts: Facts, asked: readonly Question[]): Question | null {
  if (!facts.product) return "product";
  const followUps = asked.filter((question) => question !== "product");
  if (followUps.length >= MAX_FOLLOW_UPS) return null;
  const open = FOLLOW_UPS.find(({ question, field }) => facts[field] === null && !asked.includes(question));
  return open?.question ?? null;
}
