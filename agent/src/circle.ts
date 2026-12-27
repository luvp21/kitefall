import type { Mark } from "../extension/circle.js";
import { type Language, inWords } from "./language.ts";

export type { Circled, Mark } from "../extension/circle.js";

/** The tag next to the circle is small, and the whole question is on the board and the phone anyway. */
const MOST_WORDS = 90;

function shorten(text: string): string {
  const plain = text.replace(/\s+/g, " ").trim();
  if (plain.length <= MOST_WORDS) return plain;
  const cut = plain.slice(0, MOST_WORDS - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1))}…`;
}

/** Once there was a circle, a page with nothing left to circle is most likely the one after it, such as the receipt. What was asked for before would only confuse there. */
export const markAfter = (mark: Mark, language: Language): Mark =>
  ({ ...mark, words: { ...mark.words, other: inWords(language, "All done here? Press this, and I’ll carry on", "Yahan sab ho gaya? Ise dabao, phir kaam aage badhega") } });

/** What the circle says at each kind of place. Only a place the page says nothing about gets the agent's own words. */
export function markFor({ number, what, language }: { number: number | null; what: string; language: Language }): Mark {
  const words = (english: string, hinglish: string) => inWords(language, english, hinglish);
  return {
    number,
    words: {
      name: words("Fill this in first", "Pehle ye bharo"),
      password: words("Your password goes here", "Yahan apna password daalo"),
      code: words("Type your code here", "Yahan apna code daalo"),
      card: words("Your payment details go here", "Yahan payment ki details daalo"),
      private: words("Only you fill this in", "Ye sirf tum bharo"),
      check: words("Only you can pass this check", "Ye check tumhe khud karna hai"),
      letters: words("Type the letters you see", "Jo letters dikh rahe hain, wo yahan likho"),
      press: words("Check it, then press this yourself", "Ek baar dekh lo, phir ise khud dabao"),
      other: shorten(what),
    },
    done: words("I’ve done it", "Ho gaya"),
  };
}
