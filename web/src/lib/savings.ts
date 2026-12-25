import { z } from "zod";
import { type Decision, savingOn } from "./verdict";

const MAX_ENTRIES = 500;
const MAX_PRODUCT_LENGTH = 300;

export const goalSchema = z.object({
  name: z.string().trim().min(1).max(60),
  targetInr: z.number().int().min(100).max(10_000_000),
});
export type Goal = z.infer<typeof goalSchema>;

const entrySchema = z.object({
  id: z.string().min(1).max(60),
  product: z.string().min(1).max(MAX_PRODUCT_LENGTH),
  how: z.enum(["cheaper", "skipped"]),
  amountInr: z.number().int().positive().max(100_000_000),
});
export type Entry = z.infer<typeof entrySchema>;

const bookSchema = z.object({ goal: goalSchema.nullable(), entries: z.array(entrySchema).max(MAX_ENTRIES) });
/** The shopper's savings ledger. It stays on their own device. */
export type Book = z.infer<typeof bookSchema>;
export const EMPTY_BOOK: Book = { goal: null, entries: [] };

/** What Bada Bhai is told about the goal when he decides. */
export const goalContextSchema = goalSchema.extend({ savedInr: z.number().int().nonnegative() });
export type GoalContext = z.infer<typeof goalContextSchema>;

export function parseBook(stored: string | null): Book {
  if (!stored) return EMPTY_BOOK;
  try {
    return bookSchema.parse(JSON.parse(stored));
  } catch {
    return EMPTY_BOOK;
  }
}

export const totalSaved = ({ entries }: Book) => entries.reduce((sum, entry) => sum + entry.amountInr, 0);

/** Newest first. The oldest entry goes when the ledger is full. Checked here, so one bad entry can't make the ledger unreadable. */
export function withEntry(book: Book, entry: Entry): Book {
  const product = entry.product.trim().slice(0, MAX_PRODUCT_LENGTH) || "Saamaan";
  return { ...book, entries: [entrySchema.parse({ ...entry, product }), ...book.entries].slice(0, MAX_ENTRIES) };
}
export const withoutEntry = (book: Book, id: string): Book => ({ ...book, entries: book.entries.filter((entry) => entry.id !== id) });

export const goalContext = (book: Book): GoalContext | null => (book.goal ? { ...book.goal, savedInr: totalSaved(book) } : null);

export type Choice = Pick<Entry, "how" | "amountInr">;

/**
 * What the shopper can commit to after the verdict. Nothing counts until they pick one, and only the price of the item
 * itself counts, because the other charges may belong to something else in the cart.
 */
export function savingChoices({ verdict, sameForLess, alternative }: Decision, priceInr: number | null): Choice[] {
  if (verdict === "buy" || !priceInr) return [];
  const skipped: Choice = { how: "skipped", amountInr: Math.round(priceInr) };
  if (verdict !== "switch") return [skipped];
  const saving = savingOn(sameForLess ?? alternative, priceInr);
  return saving ? [{ how: "cheaper", amountInr: saving }, skipped] : [skipped];
}
