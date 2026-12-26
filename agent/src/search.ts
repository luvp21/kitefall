import { join } from "node:path";
import { z } from "zod";
import { type Kind, createKeptSearches } from "./kept-searches.ts";
import { HOME } from "./paths.ts";

const RESULTS = 8;
const organic = z.object({ title: z.string(), link: z.string(), snippet: z.string().nullish() });
const product = z.object({ title: z.string(), price: z.string().nullish(), source: z.string().nullish(), rating: z.number().nullish(), reviews: z.number().nullish(), product_link: z.string().nullish(), link: z.string().nullish() });
const found = z.object({ organic_results: z.array(z.unknown()).nullish(), shopping_results: z.array(z.unknown()).nullish() });

const readable = <T>(items: unknown[] | null | undefined, schema: z.ZodType<T>) =>
  (items ?? []).flatMap((item) => { const parsed = schema.safeParse(item); return parsed.success ? [parsed.data] : []; }).slice(0, RESULTS);

export const canSearch = () => Boolean(process.env.SERPAPI_API_KEY);

const OVER_LIMIT = 429;
export const NO_MORE = "The searches of this month are used up. Go on without searching: open the website itself if you know it, or finish and tell the user plainly what could not be looked up";
const kept = createKeptSearches(join(HOME, "searches.json"));

/** Google results or product prices for India, through SerpApi. The same search later in the day is answered from what was found before. */
export async function search(query: string, kind: Kind, signal?: AbortSignal, memory = kept): Promise<string> {
  const known = await memory.find(query, kind);
  if (known !== null) return known;
  const found = await ask(query, kind, signal);
  await memory.keep(query, kind, found);
  return found;
}

/** Search pages themselves turn automated browsers away. */
async function ask(query: string, kind: Kind, signal?: AbortSignal): Promise<string> {
  const params = new URLSearchParams({ engine: kind === "products" ? "google_shopping" : "google", q: query, gl: "in", hl: "en", api_key: process.env.SERPAPI_API_KEY ?? "" });
  const response = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]) });
  if (response.status === OVER_LIMIT) throw new Error(NO_MORE);
  if (!response.ok) throw new Error(`Search returned ${response.status}`);
  const { organic_results, shopping_results } = found.parse(await response.json());
  const lines = kind === "products"
    ? readable(shopping_results, product).map(({ title, price, source, rating, reviews, product_link, link }) => `- ${title} | ${price ?? "no price"} | ${source ?? ""} | ${rating ? `${rating} stars from ${reviews ?? "?"} reviews` : "no rating"} | ${link ?? product_link ?? ""}`)
    : readable(organic_results, organic).map(({ title, link, snippet }) => `- ${title}\n  ${link}\n  ${snippet ?? ""}`);
  return lines.join("\n") || "Nothing found.";
}
