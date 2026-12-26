import { isPublicUrl } from "../gate.ts";
import type { Links } from "../links.ts";
import { type Misses, createPageReader, isHopeless, withoutOffers } from "./pages-read.ts";
import { type Tool, defineTool } from "../sarvam.ts";
import { NOT_AN_ENGINE, isSearchEngine } from "../search-engines.ts";
import { canSearch, search } from "../search.ts";
import type { StepKind } from "../tasks.ts";
import { describe, findVideos, readDetails, videoId } from "../youtube.ts";

const MAX_PAGES_AT_ONCE = 5;
export const KEEP_PRIVATE = "Not done: that has the user's own details in it. Leave them out.";
const text = { type: "string" };

/** The tools that only look things up. The lead and its helpers share them. */
export const LOOKUP_TOOLS: readonly Tool[] = [
  ...(canSearch() ? [defineTool("search", "Search Google. Use this instead of opening a search engine. 'products' gives prices from Indian shops.", { query: text, kind: { type: "string", enum: ["web", "products"] } })] : []),
  defineTool("read_pages", "Read the main text of 1 to 5 web pages, PDFs or Office files on the web at once, without opening a window. For a YouTube video it gives the description and chapters. The quickest way to research. Use open_url instead when you need to click, type or log in.", { urls: { type: "array", items: text } }),
  defineTool("find_videos", "Find YouTube videos and playlists, with their real links, makers and lengths. Always use this for videos instead of search or a website.", {
    query: { type: "string", description: "A few words to look for. Empty for a channel's newest videos or a whole playlist." },
    inside: { type: "string", description: "The link of one channel or playlist to look inside. Empty to look on all of YouTube." },
  }),
];

const ENOUGH = "(You have read enough. Finish now with what you have, and say what you could not confirm and where the user finds it. Go on only if the job itself is still to be done on a page.)";
const words = (value: unknown) => (typeof value === "string" ? value : "");
const short = (value: string, length = 60) => (value.length > length ? `${value.slice(0, length - 1)}…` : value);
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Everything one job shares while looking things up, so no two agents pay for the same search. */
export type Library = {
  links: Links; allowedLocal: readonly string[]; signal: AbortSignal;
  readPages: (urls: string[]) => Promise<string>;
  /** True if the text holds something the user saved about themselves. */
  isCarrying: (value: unknown) => boolean;
  searched: Map<string, Promise<string>>;
  misses: Misses;
};
type Reader = { step: (kind: StepKind, text: string, detail?: string) => void; enough: number; most: number };

/** One agent's own way in, with its own limit. More reading rarely changes the answer, but it always makes the user wait. */
export function createLookups({ links, allowedLocal, signal, readPages, isCarrying, searched, misses }: Library, { step, enough, most }: Reader) {
  let count = 0;
  let seen = "";
  let shown = "";
  const isGiven = (url: string) => links.isKnown(url) || shown.includes(url);
  const readPage = createPageReader({ read: (url) => readPages([url]), misses, isGiven });
  const hint = (told: string) => (count >= enough ? `${told}\n\n${ENOUGH}` : told);
  async function lookUp(find: () => Promise<string>): Promise<string> {
    count += 1;
    if (count > most) return "No more searching or reading. Finish with what you have, and say what you could not confirm.";
    const found = await find();
    shown += `\n${found}`;
    const own = withoutOffers(found);
    seen += `\n${own}`;
    links.trust(own);
    return hint(found);
  }
  function searchOnce(query: string, kind: "web" | "products"): Promise<string> {
    const key = `${kind}:${query.toLowerCase().trim()}`;
    const earlier = searched.get(key);
    if (earlier) return earlier;
    const now = search(query, kind, signal);
    searched.set(key, now);
    now.catch(() => searched.delete(key));
    return now;
  }
  /** A video's page says little as text, so YouTube is asked about it instead. */
  async function readAll(addresses: string[]): Promise<string> {
    const ids = addresses.flatMap((url) => videoId(url) ?? []);
    const pages = addresses.filter((url) => !videoId(url));
    const videos = ids.map((id) => readDetails(id, signal).then((video) => { links.trustVideos([video]); return describe(video); }, (cause: Error) => `## ${id}\n(${cause.message})`));
    return (await Promise.all([...videos, ...pages.map(readPage)])).join("\n\n");
  }

  return {
    count: () => count,
    /** Looking in the browser is looking too. It is never refused, as the job may need the page itself. */
    glance: (told: string) => { count += 1; return hint(told); },
    /** The helpers did most of the looking. */
    leaveToHelpers: () => { count = Math.max(count, enough - 1); },
    /** Everything this agent was shown, to check its claims against. */
    seen: () => seen,
    isHopeless: (url: string) => isHopeless(misses, url, isGiven(url)),
    actions: {
      async search({ query, kind }) {
        if (isCarrying(query)) return KEEP_PRIVATE;
        step("search", `Searching for “${short(words(query))}”`);
        return lookUp(() => searchOnce(words(query), kind === "products" ? "products" : "web"));
      },
      async find_videos({ query, inside }) {
        if (isCarrying(query) || isCarrying(inside)) return KEEP_PRIVATE;
        step("search", words(query).trim() ? `Looking on YouTube for “${short(words(query))}”` : "Looking through a YouTube channel");
        return lookUp(async () => { const { text: found, videos } = await findVideos(words(query), words(inside), signal); links.trustVideos(videos); return found; });
      },
      async read_pages({ urls }) {
        const addresses = (Array.isArray(urls) ? urls : []).map(words).filter((url) => isPublicUrl(url, allowedLocal)).slice(0, MAX_PAGES_AT_ONCE);
        if (addresses.some(isCarrying)) return KEEP_PRIVATE;
        if (addresses.length === 0) return "Give the addresses of public websites.";
        if (addresses.every(isSearchEngine)) return NOT_AN_ENGINE;
        step("web", addresses.length === 1 ? `Reading ${siteOf(addresses[0])}` : `Reading ${addresses.length} pages at once`, addresses.map(siteOf).join(", "));
        return lookUp(() => readAll(addresses.filter((url) => !isSearchEngine(url))));
      },
    } satisfies Record<string, (args: Record<string, unknown>) => Promise<string>>,
  };
}
export type Lookups = ReturnType<typeof createLookups>;
