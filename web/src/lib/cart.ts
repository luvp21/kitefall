import { z } from "zod";
import { EMPTY_FACTS, type Facts, type Question, nextQuestion } from "./facts";
import { rupees } from "./verdict";

const amount = z.number().nonnegative().max(100_000_000);

export const cartSchema = z.object({
  is_cart: z.boolean(),
  store: z.string().trim().max(60).nullish(),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    quantity: z.number().int().positive().max(1000).catch(1),
    price_inr: amount,
  })).max(60),
  total_inr: amount.nullish(),
});
export type Cart = z.infer<typeof cartSchema>;

export type CartReading = { facts: Facts; asked: Question[]; reply: string };

/** Shopping apps cut long names short, as in "Pine Tree (Ar...". Drops the broken end. */
export function tidyName(name: string): string {
  if (!/(\.\.\.|…)$/.test(name)) return name;
  return name.replace(/\s*\([^)]*(\.\.\.|…)$/, "").replace(/(\.\.\.|…)$/, "").trim() || name;
}

const costliest = (items: Cart["items"]) =>
  items.reduce((top, item) => (item.price_inr > top.price_inr ? item : top));

/** What the shopper pays beyond the visible items, or null when it can't be worked out. */
export function extraCharges({ items, total_inr }: Cart): number | null {
  if (!total_inr || items.length === 0) return null;
  const extra = total_inr - items.reduce((sum, item) => sum + item.price_inr, 0);
  return extra > 0 ? extra : null;
}

/** Turns a cart into the start of a consultation. Written in code, so every amount is exact. */
export function readingFor(cart: Cart): CartReading {
  if (!cart.is_cart) {
    return { facts: EMPTY_FACTS, asked: [], reply: "Isme cart nahi dikh raha. Cart ya checkout wali screen bhejo." };
  }
  if (cart.items.length === 0) {
    return { facts: EMPTY_FACTS, asked: [], reply: "Total dikh raha hai, par saamaan nahi. Thoda upar scroll karke wo hissa bhejo jahan cheezein dikhti hain." };
  }
  const main = costliest(cart.items);
  const extra = extraCharges(cart);
  const facts: Facts = {
    ...EMPTY_FACTS,
    product: tidyName(main.name),
    store: cart.store || null,
    priceInr: main.price_inr > 0 ? main.price_inr : null,
    extraInr: extra,
  };
  const itemsTotal = cart.items.reduce((sum, item) => sum + item.price_inr, 0);
  const money = extra
    ? `Saamaan ${rupees(itemsTotal)} ka hai, par dena hai ${rupees(itemsTotal + extra)}. Baaki ${rupees(extra)} delivery, handling ya screen ke bahar ki cheezon ke ho sakte hain.`
    : `Dikh gaya, ${rupees(itemsTotal)} ka saamaan hai.`;
  const question = nextQuestion(facts, []);
  return {
    facts,
    asked: question ? [question] : [],
    reply: `${money} ${facts.product} kis kaam ke liye chahiye, aur kitni baar use hoga?`,
  };
}
