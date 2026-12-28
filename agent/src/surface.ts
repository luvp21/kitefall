import type { ListWindow } from "./batch/own-window.ts";
import type { Circled, Mark } from "./circle.ts";
import type { ElementFacts } from "./gate.ts";
import type { WaitForFile } from "./saved-file.ts";

/** What only a person can do on a page: a whole page of it, a box to tick, or letters to type. */
export type RobotCheck = "page" | "box" | "letters";
/** `data` is written in base64, as it goes to the page in words. With `isMore` the files that are in the box already stay there. */
export type Upload = { number: number; name: string; type: string; data: string; isMore: boolean };
/** A page the agent can work on: one of its own Chrome windows, a window in the user's Chrome, or a tab they handed over. */
export type Surface = {
  /** The page in words, with a number for everything that can be used. */
  read: () => Promise<string>;
  /** The CAPTCHA that is still open there, or null. */
  robotCheck: () => Promise<RobotCheck | null>;
  facts: (number: number) => Promise<ElementFacts>;
  fill: (number: number, text: string) => Promise<void>;
  choose: (number: number, option: string) => Promise<void>;
  /** Puts a file into an upload box. Comes back with the names of the files that are in it then. */
  attach?: (file: Upload) => Promise<string[]>;
  /** Resolves to false if the page tried to send a form and that wasn't allowed. */
  press: (action: "click" | "enter", number: number, isAllowed: boolean) => Promise<boolean>;
  open: (url: string) => Promise<void>;
  /** Right before a press that may save a file. */
  expectFile?: () => Promise<WaitForFile>;
  /** A file came instead of a new page, so there is nothing more to wait for. */
  stay?: () => Promise<void>;
  /** One screen further, or to the first place with these words. Resolves to false if the end was reached before, or the words are nowhere. */
  scroll: (words?: string) => Promise<boolean>;
  /** While the user is using the page themselves, nothing is held back. */
  handOver: (isUsing: boolean) => Promise<void>;
  /** Circles the place on the page where the user is needed, and moves on with them. Null takes it away. */
  circle: (mark: Mark | null) => Promise<Circled>;
  /** Puts a field for their answer on the page, next to what it is about. Comes back with the answer once it was sent. */
  ask?: (mark: Mark) => Promise<string | null>;
  /** Brings the page to the front, unless the user is busy with something else. */
  comeForward?: () => Promise<void>;
  release: (wasStopped: boolean) => Promise<void>;
  /** A window in the user's own Chrome, where every website knows them. */
  isTheirs?: boolean;
  /** Only windows Kitefall opened have it. In a handed-over tab the side panel does this. */
  list?: ListWindow;
};

export function noProblem(problem: string | void | null): void {
  if (problem) throw new Error(problem);
}

export function someFacts(facts: ElementFacts | null): ElementFacts {
  if (!facts) throw new Error("There is no element with that number now");
  return facts;
}
