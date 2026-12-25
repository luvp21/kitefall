import { z } from "zod";

export const offerSchema = z.object({
  title: z.string().max(300),
  store: z.string().max(100),
  priceInr: z.number().positive(),
  link: z.url({ protocol: /^https$/ }),
  rating: z.number().min(0).max(5).nullable(),
  reviews: z.number().int().nonnegative().nullable(),
  isSameModel: z.boolean(),
  isKnownStore: z.boolean(),
});
export type Offer = z.infer<typeof offerSchema>;

export type SearchResult =
  | { status: "ok"; offers: Offer[]; checkedAt: string }
  | { status: "unavailable" | "failed" };

/** Below this share of the quoted price, a "match" is usually a case, a spare part or a fake. */
const SUSPICIOUS_PRICE_SHARE = 0.4;
const FILLER = new Set(["the", "a", "an", "for", "with", "and", "new"]);
/** Carts describe products at length. These words say what it is, not which one, so another shop may leave them out. */
const DESCRIPTIONS = new Set(["bluetooth", "wireless", "truly", "true", "tws", "wired", "earbuds", "buds", "earphones", "earphone", "headphones",
  "headphone", "headset", "smartphone", "mobile", "phone", "smartwatch", "watch", "camera", "mirrorless", "laptop", "speaker", "mixer",
  "grinder", "in", "ear", "black", "white", "blue", "red", "green", "grey", "gray", "silver", "gold", "pink", "purple"]);
/** Words that make it a different product: a "141 Pro" is not a "141", and a combo is not the item alone. */
const VARIANTS = new Set(["pro", "plus", "max", "ultra", "lite", "mini", "neo", "fe", "se", "gen", "ii", "iii", "iv", "mk2", "mark",
  "anc", "combo", "kit", "bundle", "case", "cover", "refurbished", "renewed", "used"]);
const KNOWN_STORES = ["amazon.in", "flipkart", "shopsy", "jiomart", "croma", "reliance digital", "vijay sales", "tata cliq", "tatacliq",
  "myntra", "ajio", "nykaa", "meesho", "zepto", "blinkit", "instamart", "bigbasket", "decathlon", "ikea", "lenskart", "firstcry"];
/** They ship from abroad, so prices are inflated and customs or warranty can go wrong. */
const IMPORTERS = ["ubuy", "desertcart", "etoren"];
const MIN_SAVING_INR = 30;
const MIN_SAVING_SHARE = 0.05;

const rawResultSchema = z.object({
  title: z.string(),
  source: z.string(),
  extracted_price: z.number().positive(),
  product_link: z.string(),
  rating: z.number().optional(),
  reviews: z.number().optional(),
  second_hand_condition: z.string().optional(),
});

function words(value: string): string[] {
  return value.toLowerCase()
    .replace(/(\d+)\s*(?:watts?|w)\b/g, "$1w")
    .replace(/(\d+)\s*(gb|tb|mah|ml|kg|inch)\b/g, "$1$2")
    .split(/[^\p{L}\p{N}]+/u).filter((word) => word && !FILLER.has(word));
}

/** Only a named model, such as "boAt Airdopes 141", can be matched. "Earphones" cannot. */
/** The words that say which product it is, or all of them when little else is left. */
function namingWords(product: string): string[] {
  const all = words(product);
  const naming = all.filter((word) => !DESCRIPTIONS.has(word));
  return naming.length < 2 ? all : naming;
}

/** What to search for. A model number is enough on its own, and extra words from a cart hide cheaper listings. */
export function searchName(product: string): string {
  const naming = namingWords(product);
  return naming.length >= 2 && naming.some((word) => /\d/.test(word)) ? naming.join(" ") : product;
}

export function isSameModel(product: string, title: string): boolean {
  const wanted = namingWords(product);
  if (wanted.length < 2 || !wanted.some((word) => /\d/.test(word))) return false;
  const found = new Set(words(title));
  if ([...found].some((word) => VARIANTS.has(word) && !wanted.includes(word))) return false;
  return wanted.every((word) => found.has(word));
}

const simplify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A large Indian retailer, or the brand's own shop, such as "boAt" for boAt earphones. */
function isKnownStore(store: string, title: string): boolean {
  const name = store.toLowerCase();
  return KNOWN_STORES.some((known) => name.includes(known)) || simplify(store) === simplify(words(title)[0] ?? "");
}

/** The same listing often appears several times. Keeps the cheapest from each shop. */
function withoutRepeats(offers: Offer[]): Offer[] {
  const best = offers.toSorted((a, b) => a.priceInr - b.priceInr);
  const key = (offer: Offer) => `${simplify(offer.store)}|${offer.title.toLowerCase()}`;
  const firsts = new Map(best.toReversed().map((offer) => [key(offer), offer]));
  return offers.filter((offer) => firsts.get(key(offer)) === offer);
}

export function parseOffers(raw: unknown, product: string, quotedPrice: number | null): Offer[] {
  if (!Array.isArray(raw)) return [];
  const floor = (quotedPrice ?? 0) * SUSPICIOUS_PRICE_SHARE;
  const offers = raw.flatMap((item): Offer[] => {
    const result = rawResultSchema.safeParse(item);
    if (!result.success || result.data.second_hand_condition || result.data.extracted_price < floor) return [];
    const { title, source, extracted_price, product_link, rating, reviews } = result.data;
    if (IMPORTERS.some((importer) => source.toLowerCase().includes(importer))) return [];
    const offer = offerSchema.safeParse({
      title: title.slice(0, 300),
      store: source.slice(0, 100),
      priceInr: extracted_price,
      link: product_link,
      rating: rating ?? null,
      reviews: reviews ?? null,
      isSameModel: isSameModel(product, title),
      isKnownStore: isKnownStore(source, title),
    });
    return offer.success ? [offer.data] : [];
  });
  return withoutRepeats(offers);
}

/** The same model at a known store, but only when the saving is worth the trouble of switching. */
export function sameModelForLess(offers: readonly Offer[], quotedPrice: number | null, currentStore: string | null): Offer | null {
  if (!quotedPrice) return null;
  const highest = quotedPrice - Math.max(MIN_SAVING_INR, quotedPrice * MIN_SAVING_SHARE);
  const here = simplify(currentStore ?? "");
  return offers
    .filter((offer) => offer.isSameModel && offer.isKnownStore && offer.priceInr <= highest)
    .filter((offer) => !here || !simplify(offer.store).includes(here))
    .reduce<Offer | null>((best, offer) => (!best || offer.priceInr < best.priceInr ? offer : best), null);
}

const MIN_RATING = 4;
const MIN_REVIEWS = 50;

/** The best-reviewed option that costs less than the shopper was quoted. */
export function betterValue(offers: readonly Offer[], quotedPrice: number | null): Offer | null {
  return offers
    .filter((offer) => !offer.isSameModel && offer.isKnownStore && (offer.rating ?? 0) >= MIN_RATING && (offer.reviews ?? 0) >= MIN_REVIEWS)
    .filter((offer) => quotedPrice === null || offer.priceInr < quotedPrice)
    .toSorted((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviews ?? 0) - (a.reviews ?? 0))[0] ?? null;
}
