const MOST = 40;
/** Words that stand over many things in a list, and say nothing about this one. */
const SAYS_NOTHING = /^(sponsored|ad|new|best ?seller|popular|limited .*|save .*|\W*|[\W\d]*)$/i;

/** What a button belongs to when the page has several of the same name, such as the train over "Book now". `part` is everything that stands with it. */
export function standsFor(part: string | undefined): string {
  const name = part?.split(", ").find((line) => !SAYS_NOTHING.test(line.trim()))?.trim();
  if (!name) return "";
  return ` for ${name.length > MOST ? `${name.slice(0, MOST - 1).trimEnd()}…` : name}`;
}

/** What the agent hears after it went further down a page, or straight to the words it wanted. */
export function tellScrolled(wanted: string, isThere: boolean): string {
  if (wanted) return isThere ? `Here is “${wanted}”.` : `“${wanted}” is nowhere on this page. It may be written in another way, or belong to another page.`;
  return isThere ? "Scrolled." : "That was the end already. You have seen the whole page, so what it says is all there is.";
}
