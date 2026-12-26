/** Starts the line of a link that a page offers. It is a way to go on, and neither trusted nor a proof that the page behind it was read. */
export const OFFERED = "→ ";
const OFFERED_LINE = new RegExp(`^${OFFERED}.*$`, "gm");
export const withoutOffers = (text: string) => text.replace(OFFERED_LINE, "");

const MOST_MISSES = 2;
const siteOf = (url: string) => URL.parse(url)?.hostname.replace(/^www\./, "") ?? url;
/** What the page itself says, without its title and address. */
const bodyOf = (page: string) => withoutOffers(page).split("\n").slice(2).join("\n").trim();
const isEmpty = (page: string, url: string) => page.includes(`${url}\n(It could not be read`) || page.includes(`${url}\n(No text)`);

/** How often made-up addresses led nowhere, for each website. One that works takes one off again. All agents of a job share it. */
export type Misses = Map<string, number>;
const isHomePage = (url: string) => { const at = URL.parse(url); return at !== null && at.pathname === "/" && at.search === ""; };
/** Another guess on a website where guesses keep leading nowhere. Its home page is no guess. */
export const isHopeless = (misses: Misses, url: string, isGiven: boolean) => !isGiven && !isHomePage(url) && (misses.get(siteOf(url)) ?? 0) >= MOST_MISSES;
export const tellHopeless = (url: string) => `Not opened: made-up addresses on ${siteOf(url)} led nowhere before. Use a link that a page offered, another website, or finish and say what is missing.`;
type Reading = { read: (url: string) => Promise<string>; misses: Misses; /** True for an address that came from somewhere and wasn't made up. */ isGiven: (url: string) => boolean };

/** Reads pages for one agent, and ends the guessing on a site where made-up addresses keep leading nowhere. */
export function createPageReader({ read, misses, isGiven }: Reading) {
  let bodies: ReadonlySet<string> = new Set();
  return async (url: string): Promise<string> => {
    const site = siteOf(url);
    const isGuess = !isGiven(url);
    if (isHopeless(misses, url, !isGuess)) return `## ${url}\n(${tellHopeless(url)})`;
    const page = await read(url);
    const body = bodyOf(page);
    const isRepeat = body !== "" && bodies.has(body);
    if (isGuess) misses.set(site, Math.max(0, (misses.get(site) ?? 0) + (isRepeat || isEmpty(page, url) ? 1 : -1)));
    bodies = new Set([...bodies, body]);
    return isRepeat ? `## ${url}\n(The same page as one you have read, so there is nothing new here.)` : page;
  };
}
