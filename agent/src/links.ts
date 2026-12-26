import { z } from "zod";
import { isPublicUrl } from "./gate.ts";
import { withoutDashes } from "./language.ts";
import { type Video, linkTo, videoId } from "./youtube.ts";

export const MAX_TABS = 10;
const MAX_WHY = 160;
const MAX_TITLE = 160;
const ADDRESS = /https?:\/\/[^\s<>"'|)\]]+/g;

/** One page in the order the user should look at it. */
export const listed = z.object({ url: z.string(), title: z.string(), by: z.string(), why: z.string(), seconds: z.number().nullable(), doneAt: z.number().nullable() });
export type Listed = z.infer<typeof listed>;
const wanted = z.array(z.object({ url: z.string().trim(), title: z.string().trim().catch(""), why: z.string().trim().catch("") })).min(1);
type Options = { said: string; allowedLocal: readonly string[]; lookUpVideo: (id: string) => Promise<Video> };

const plain = (address: string) => { const url = URL.parse(address); if (url) url.hash = ""; return url?.href ?? address; };

/**
 * Remembers which links came from a search or from the user. Only those open in the user's own browser without a question,
 * so no web page can slip in an address of its own.
 */
export function createLinks({ said, allowedLocal, lookUpVideo }: Options) {
  let known: ReadonlySet<string> = new Set();
  let videos: ReadonlyMap<string, Video> = new Map();
  const trust = (text: string) => { known = new Set([...known, ...(text.match(ADDRESS) ?? []).map((address) => plain(address.replace(/[.,;:!?]+$/, "")))]); };
  trust(said);

  /** A video's name and length come from YouTube and not from the agent, and a made-up link is found out here. */
  async function readOne({ url, title, why }: z.infer<typeof wanted>[number]): Promise<Listed & { isKnown: boolean }> {
    const id = videoId(url);
    const rest = { why: withoutDashes(why).slice(0, MAX_WHY), doneAt: null };
    if (!id) return { url: plain(url), title: withoutDashes(title).slice(0, MAX_TITLE) || new URL(url).hostname, by: "", seconds: null, ...rest, isKnown: known.has(plain(url)) };
    const video = videos.get(id) ?? await lookUpVideo(id);
    return { url: linkTo(id), title: video.title, by: video.channel, seconds: video.seconds, ...rest, isKnown: true };
  }

  return {
    trust,
    isKnown: (url: string) => known.has(plain(url)),
    trustVideos(found: readonly Video[]) { videos = new Map([...videos, ...found.map((video) => [video.id, video] as const)]); },
    /** The pages in order, and the addresses that need the user's yes first. */
    async read(tabs: unknown): Promise<{ list: Listed[]; unsure: string[] }> {
      const parsed = wanted.safeParse(tabs);
      if (!parsed.success) throw new Error("Give each page as an object with url, title and why");
      const blocked = parsed.data.find(({ url }) => !isPublicUrl(url, allowedLocal));
      if (blocked) throw new Error(`Only public websites can be opened, and this isn't one: ${blocked.url}`);
      const pages = await Promise.all(parsed.data.slice(0, MAX_TABS).map(readOne));
      const once = pages.filter(({ url }, index) => pages.findIndex((page) => page.url === url) === index);
      return { list: once.map(({ isKnown, ...page }) => page), unsure: once.filter(({ isKnown }) => !isKnown).map(({ url }) => url) };
    },
  };
}
export type Links = ReturnType<typeof createLinks>;
