import { setTimeout as wait } from "node:timers/promises";
import type { Page } from "playwright-core";
import { z } from "zod";
import { chooseIn, clearCursorIn, factsIn, fillIn, pointIn, pressIn } from "../../extension/inpage.js";
import { PRIVATE_WORDS } from "../../extension/private.js";
import { findIn, stateIn, stopWatchingIn, watchIn } from "../../extension/watch.js";
import type { Found, RowPage } from "../handed-tab.ts";
import { inTime } from "../in-time.ts";
import type { PageState } from "./ending.ts";
import { type ShownStep, shownStep } from "./pattern.ts";
import type { Shown } from "./typing.ts";

/** A place of our own next to the page's scripts. They can neither see it nor send anything from it. */
const WORLD = "kitefall";
const TAP_MS = 150;
const LOAD_MS = 10_000;
const TRIES = 3;

const heard = z.object({ step: shownStep.optional(), saw: z.string().optional(), began: z.boolean().optional() });
type Note = { step?: ShownStep; saw?: string; at: number };
/** Watching one window while a row is typed into it. */
export type Watch = { /** What was done since it began, with the page's answer. */ shown: () => Promise<Shown>; stop: () => Promise<void> };
/** What the typing of a list needs from one of Kitefall's own windows. */
export type ListWindow = { watch: () => Promise<Watch>; typeIn: (site: string) => RowPage };

const call = (func: (...given: never[]) => unknown, ...given: unknown[]) => `(${func})(${given.map((one) => JSON.stringify(one)).join(",")})`;
const isPress = ({ kind }: ShownStep) => kind === "press" || kind === "enter";

/** Puts the notes in order: what the page said before the last press, and what it said after it. */
export function asShown(notes: readonly Note[], path: string): Shown {
  const lastPress = notes.findLastIndex(({ step }) => step && isPress(step));
  const steps = notes.flatMap(({ step }) => (step ? [step] : []));
  return {
    steps, path, tookMs: notes.length > 0 ? notes.at(-1)!.at - notes[0].at : 0,
    saw: notes.flatMap(({ saw }, index) => (saw ? [{ text: saw, isAfter: lastPress >= 0 && index > lastPress }] : [])),
  };
}

/** Notes what is typed and pressed in the window, on every page it goes to, until it is told to stop. */
async function watchWindow(page: Page): Promise<Watch> {
  let notes: readonly Note[] = [];
  const session = await page.context().newCDPSession(page);
  session.on("Runtime.bindingCalled", ({ name, payload }) => {
    if (name !== "kitefallNote") return;
    const { data } = heard.safeParse(JSON.parse(payload));
    if (data?.step || data?.saw) notes = [...notes, { step: data.step, saw: data.saw, at: Date.now() }];
  });
  await session.send("Runtime.enable");
  await session.send("Page.enable");
  await session.send("Runtime.addBinding", { name: "kitefallNote", executionContextName: WORLD });
  const start = call(watchIn, PRIVATE_WORDS);
  const source = `if (window === top) { const start = () => ${start}; document.readyState === "loading" ? addEventListener("DOMContentLoaded", start, { once: true }) : start(); }`;
  const { identifier } = await session.send("Page.addScriptToEvaluateOnNewDocument", { source, worldName: WORLD, runImmediately: true });
  return {
    shown: async () => asShown(notes, new URL(page.url()).pathname),
    async stop() {
      await session.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      const { frameTree } = await session.send("Page.getFrameTree");
      const { executionContextId: contextId } = await session.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: WORLD });
      await session.send("Runtime.evaluate", { expression: call(stopWatchingIn), contextId });
      await session.detach();
    },
  };
}

/** The same steps as in a tab that was handed over, in one of our own windows. It never leaves the website it began on. */
function typeInWindow(page: Page, site: string, setOpen: (isOpen: boolean) => void): RowPage {
  let checked = "";
  async function inPage<Result>(func: (...given: never[]) => Result, given: unknown[] = [], tries = TRIES): Promise<Awaited<Result>> {
    await page.waitForLoadState("domcontentloaded", { timeout: LOAD_MS });
    if (new URL(page.url()).origin !== site) throw new Error(`The window is no longer on ${site}`);
    try {
      return await page.evaluate(call(func, ...given)) as Awaited<Result>;
    } catch (cause) {
      // The page moved on while it was being looked at.
      if (tries <= 1 || !/context was destroyed|navigat/i.test((cause as Error).message)) throw cause;
      await wait(TAP_MS);
      return inPage(func, given, tries - 1);
    }
  }
  const show = async (isQuick: boolean) => (isQuick ? null : await inPage(pointIn, [1]) ?? null);
  return {
    async find(target): Promise<Found> {
      setOpen(true);
      const found = await inPage(findIn, [target]);
      if (found) checked = (await inPage(factsIn, [1]))?.label ?? "";
      return found;
    },
    put: async (action, value, isQuick) => await show(isQuick) ?? (action === "choose" ? await inPage(chooseIn, [1, value]) : await inPage(fillIn, [1, value])) ?? null,
    async tap(action, isQuick) {
      const lost = await show(isQuick);
      if (lost) return lost;
      // Only once: a press that takes the page away has worked, and a second one would send the row twice.
      const problem = await inPage(pressIn, [1, action, checked], 1).catch((cause: Error) => { if (/context was destroyed|navigat/i.test(cause.message)) return null; throw cause; });
      await wait(TAP_MS);
      return problem ?? null;
    },
    state: (): Promise<PageState> => inPage(stateIn),
    async open(url) {
      if (new URL(url).origin !== site) throw new Error("That is another website");
      await page.goto(url, { timeout: LOAD_MS, waitUntil: "domcontentloaded" });
    },
    async clear() { setOpen(false); await page.evaluate(call(clearCursorIn)); },
  };
}

/** `setOpen` lets forms be sent. It is only called while a list is typed that the user said yes to. */
export function listWindow(page: Page, setOpen: (isOpen: boolean) => void, answerMs: number): ListWindow {
  return {
    watch: () => inTime(watchWindow(page), answerMs),
    typeIn(site) {
      const own = typeInWindow(page, site, setOpen);
      return Object.fromEntries(Object.entries(own).map(([name, act]) => [name, (...given: unknown[]) => inTime((act as (...all: unknown[]) => Promise<unknown>)(...given), answerMs)])) as RowPage;
    },
  };
}
