import type { Mark } from "../extension/circle.js";
import { type Language, inWords } from "./language.ts";

export type { Circled, Mark } from "../extension/circle.js";

/** The tag next to the circle is small, and the whole question is on the board and the phone anyway. */
const MOST_WORDS = 90;

function shorten(text: string, most = MOST_WORDS): string {
  const plain = text.replace(/\s+/g, " ").trim();
  if (plain.length <= most) return plain;
  const cut = plain.slice(0, most - 1);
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
      letters: words("Type the answer here", "Iska jawab yahan likho"),
      press: words("Check it, then press this yourself", "Ek baar dekh lo, phir ise khud dabao"),
      other: shorten(what),
    },
    done: words("I’ve done it", "Ho gaya"),
  };
}

/** A question can name a few choices, each on its own line, and none of them may be cut off. */
const MOST_QUESTION = 480;
const inLines = (question: string) => question.replace(/\s*[—–]\s+/g, ", ").split("\n").map((line) => shorten(line, MOST_QUESTION)).filter(Boolean).join("\n").slice(0, MOST_QUESTION);
/** A question with a field for the answer, and a button for each choice there is. `number` is the place on the page it is about. */
export const markToAsk = ({ number, question, choices = [], language }: { number: number | null; question: string; choices?: readonly string[]; language: Language }): Mark => {
  const mark = markFor({ number, what: "", language });
  return { ...mark, words: { ...mark.words, other: inLines(question) }, ...(choices.length > 0 && { picks: choices.map((choice) => ({ label: choice, says: choice })) }), hint: choices.length > 0 ? inWords(language, "Or type something else", "Ya kuch aur likho") : inWords(language, "Type your answer", "Apna jawab likho"), done: inWords(language, "Send", "Bhejo") };
};

/** The answer if they press the button themselves, or go on to another page, instead of saying yes or no. */
export const THEIRS = "They went on themselves";
/** A yes or no about one button, right next to it. `from` is the address of the page it is asked on. */
export const markToApprove = ({ number, what, detail = "", from, language }: { number: number; what: string; detail?: string; from: string; language: Language }): Mark => {
  const mark = markFor({ number, what: "", language });
  const picks = [{ label: inWords(language, "Yes", "Haan"), says: "yes" }, { label: inWords(language, "No", "Nahi"), says: "no" }];
  return { ...mark, words: { ...mark.words, other: inLines(`${what}?\n${detail}`) }, picks, theirs: { says: THEIRS, from } };
};
