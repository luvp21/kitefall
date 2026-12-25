import "server-only";
import { type SearchResult, parseOffers, searchName } from "./offers";

const SEARCH_URL = "https://serpapi.com/search.json";
const TIMEOUT_MS = 20_000;
const CACHE_MS = 30 * 60 * 1000;
const MAX_CACHED = 200;
const cache = new Map<string, { at: number; raw: unknown }>();

async function fetchListings(product: string, key: string): Promise<{ at: number; raw: unknown }> {
  const name = searchName(product);
  const cacheKey = name.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached;
  const query = new URLSearchParams({ engine: "google_shopping", q: name, gl: "in", hl: "en", api_key: key });
  const response = await fetch(`${SEARCH_URL}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  // The URL holds the key, so only the status is reported.
  if (!response.ok) throw new Error(`Product search returned ${response.status}`);
  const entry = { at: Date.now(), raw: (await response.json()).shopping_results };
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, entry);
  return entry;
}

export async function searchOffers(product: string, quotedPrice: number | null): Promise<SearchResult> {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) return { status: "unavailable" };
  try {
    const { at, raw } = await fetchListings(product, key);
    return { status: "ok", offers: parseOffers(raw, product, quotedPrice).slice(0, 20), checkedAt: new Date(at).toISOString() };
  } catch (error) {
    console.error("Product search failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "failed" };
  }
}
