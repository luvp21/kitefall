import type { ListWindow } from "./batch/own-window.ts";
import type { ElementFacts } from "./gate.ts";

/** A page the agent can work on: one of its own Chrome windows, or a tab the user handed over. */
export type Surface = {
  /** The page in words, with a number for everything that can be used. */
  read: () => Promise<string>;
  facts: (number: number) => Promise<ElementFacts>;
  fill: (number: number, text: string) => Promise<void>;
  choose: (number: number, option: string) => Promise<void>;
  /** Resolves to false if the page tried to send a form and that wasn't allowed. */
  press: (action: "click" | "enter", number: number, isAllowed: boolean) => Promise<boolean>;
  open: (url: string) => Promise<void>;
  scroll: () => Promise<void>;
  /** While the user is using the page themselves, nothing is held back. */
  handOver: (isUsing: boolean) => Promise<void>;
  release: (wasStopped: boolean) => Promise<void>;
  /** Only Kitefall's own windows have it. In a handed-over tab the side panel does this. */
  list?: ListWindow;
};

export function noProblem(problem: string | void | null): void {
  if (problem) throw new Error(problem);
}

export function someFacts(facts: ElementFacts | null): ElementFacts {
  if (!facts) throw new Error("There is no element with that number now");
  return facts;
}
