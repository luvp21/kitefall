import "server-only";
import { getCache } from "@vercel/functions";
import { isWithinDailyLimit } from "./limits";
import { type SearchResult, parseOffers, searchName } from "./offers";

const SEARCH_URL = "https://serpapi.com/search.json";
const TIMEOUT_MS = 20_000;
/** Every lookup counts towards a small monthly allowance, so results are shared for a few hours. The page shows their time. */
const CACHE_SECONDS = 6 * 60 * 60;
type Listings = { at: number; raw: unknown };

/** Returns null when today's lookups are used up. */
async function fetchListings(product: string, key: string): Promise<Listings | null> {
  const name = searchName(product);
  const cacheKey = name.toLowerCase();
  const cache = getCache({ namespace: "listings" });
  const cached = (await cache.get(cacheKey)) as Listings | null | undefined;
  if (cached) return cached;
  if (!(await isWithinDailyLimit("lookup"))) return null;
  const query = new URLSearchParams({ engine: "google_shopping", q: name, gl: "in", hl: "en", api_key: key });
  const response = await fetch(`${SEARCH_URL}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  // The URL holds the key, so only the status is reported.
  if (!response.ok) throw new Error(`Product search returned ${response.status}`);
  const entry = { at: Date.now(), raw: (await response.json()).shopping_results };
  await cache.set(cacheKey, entry, { ttl: CACHE_SECONDS });
  return entry;
}

export async function searchOffers(product: string, quotedPrice: number | null): Promise<SearchResult> {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) return { status: "unavailable" };
  try {
    const listings = await fetchListings(product, key);
    if (!listings) return { status: "unavailable" };
    const { at, raw } = listings;
    return { status: "ok", offers: parseOffers(raw, product, quotedPrice).slice(0, 20), checkedAt: new Date(at).toISOString() };
  } catch (error) {
    console.error("Product search failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "failed" };
  }
}
