import { z } from "zod";

const RESULTS = 8;
const organic = z.object({ title: z.string(), link: z.string(), snippet: z.string().nullish() });
const product = z.object({ title: z.string(), price: z.string().nullish(), source: z.string().nullish(), rating: z.number().nullish(), reviews: z.number().nullish(), product_link: z.string().nullish(), link: z.string().nullish() });
const found = z.object({ organic_results: z.array(z.unknown()).nullish(), shopping_results: z.array(z.unknown()).nullish() });

const readable = <T>(items: unknown[] | null | undefined, schema: z.ZodType<T>) =>
  (items ?? []).flatMap((item) => { const parsed = schema.safeParse(item); return parsed.success ? [parsed.data] : []; }).slice(0, RESULTS);

export const canSearch = () => Boolean(process.env.SERPAPI_API_KEY);

/** Google results or product prices for India, through SerpApi. Search pages themselves turn automated browsers away. */
export async function search(query: string, kind: "web" | "products", signal?: AbortSignal): Promise<string> {
  const params = new URLSearchParams({ engine: kind === "products" ? "google_shopping" : "google", q: query, gl: "in", hl: "en", api_key: process.env.SERPAPI_API_KEY ?? "" });
  const response = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]) });
  if (!response.ok) throw new Error(`Search returned ${response.status}`);
  const { organic_results, shopping_results } = found.parse(await response.json());
  const lines = kind === "products"
    ? readable(shopping_results, product).map(({ title, price, source, rating, reviews, product_link, link }) => `- ${title} | ${price ?? "no price"} | ${source ?? ""} | ${rating ? `${rating} stars from ${reviews ?? "?"} reviews` : "no rating"} | ${link ?? product_link ?? ""}`)
    : readable(organic_results, organic).map(({ title, link, snippet }) => `- ${title}\n  ${link}\n  ${snippet ?? ""}`);
  return lines.join("\n") || "Nothing found.";
}
