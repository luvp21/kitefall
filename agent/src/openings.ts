import { isSamePage, ownerOf } from "./travel.ts";

/** Moves after which a page may say something new. */
const DOES_SOMETHING: ReadonlySet<string> = new Set(["click", "press_enter", "type_text", "choose", "fill_fields", "attach_file", "type_the_rest", "ask_user", "hand_over"]);
const MOST_LOOKS = 2;
const MOST_GUESSES = 3;
const SAME_PAGE = "Not opened, because you are on this page already and it is below. Opening it again would lose what was typed and found there. Read what it says now. Only if it is really broken, or if you need it empty, such as for a second application, open it once more.";
const WHAT_NOW = "If what the user wants is not among the choices of a page you saw, open that page and ask them with ask_user which one to take, naming the choices. Otherwise go on with what is there, or finish and say what is missing.";
const SEEN_ENOUGH = `Not opened. You have opened this page twice and done nothing in between, so it says nothing new. ${WHAT_NOW}`;
const GUESSING = `Not opened. You are making up addresses on this website, and what the user wants is not hidden under one of them. ${WHAT_NOW}`;

type Look = { url: string; isGuess: boolean };
const isOnSameSite = (one: string, other: string) => URL.canParse(one) && URL.canParse(other) && ownerOf(one) === ownerOf(other);

/** Keeps a job from opening pages again and again in the hope that one of them says something else. `first` is what has to be asked before any page opens. */
export function createOpenings(first: string | null = null) {
  let toAsk = first;
  let reopened: ReadonlySet<string> = new Set();
  let looks: readonly Look[] = [];
  return {
    /** What to answer instead of opening this page, or null if it may be opened. `here` is the page it is on, `isGiven` tells that the address came from the user or a search. */
    refuse(url: string, here: string, isGiven: boolean): string | null {
      if (toAsk) { const told = toAsk; toAsk = null; return told; }
      if (isSamePage(here, url) && !reopened.has(here)) { reopened = new Set([...reopened, here]); return SAME_PAGE; }
      const before = looks.filter((look) => isSamePage(look.url, url)).length;
      if (before >= MOST_LOOKS) return SEEN_ENOUGH;
      // A page seen before is no guess, so the way back to a real one is always open.
      const isGuess = !isGiven && before === 0;
      if (isGuess && looks.filter((look) => look.isGuess && isOnSameSite(look.url, url)).length >= MOST_GUESSES) {
        // Said once for every few guesses, as now and then such an address is right.
        looks = looks.map((look) => ({ ...look, isGuess: false }));
        return GUESSING;
      }
      looks = [...looks, { url, isGuess }];
      return null;
    },
    did(move: string) {
      if (move === "ask_user") toAsk = null;
      if (DOES_SOMETHING.has(move)) looks = [];
    },
  };
}
