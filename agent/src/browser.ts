import { readFile, stat } from "node:fs/promises";
import { OFFERED } from "./crew/pages-read.ts";
import { type BrowserContext, type Download, type Page, chromium } from "playwright-core";
import { circleIn, seekSpotIn } from "../extension/circle.js";
import { PRIVATE_WORDS } from "../extension/private.js";
import { attachIn, busyIn, catchUploadsIn, chooseIn, clearCursorIn, factsIn, pointIn, readPageIn, robotCheckIn, scrollIn } from "../extension/inpage.js";
import { listWindow } from "./batch/own-window.ts";
import { isPublicUrl } from "./gate.ts";
import { inTime } from "./in-time.ts";
import { CHROME_FLAGS, UNSEEN_CHROME_FLAGS } from "./system.ts";
import type { WaitForFile } from "./saved-file.ts";
import { type Surface, noProblem, someFacts } from "./surface.ts";
import { isFileType, isWebFile } from "./web-file.ts";
import { MAX_FILE } from "./attached.ts";

const APPROVAL_LASTS_MS = 8000;
const ACTION_TIMEOUT_MS = 6000;
const PAGE_TIMEOUT_MS = 25_000;
/** Longer than any of the limits inside. A page whose own code never stops would otherwise hold a job forever. */
const ANSWER_MS = 32_000;
const SETTLE_MS = 600;
/** The longest wait for what a press asked the website for, while the page says that it is still loading. */
const ANSWERS_WITHIN_MS = 8000;
const LOOK_MS = 150;
const FILE_LOOK_MS = 200;
const HEARS_FILES_MS = 90_000;
const READ_TIMEOUT_MS = 12_000;
const READ_SETTLE_MS = 800;
const MAX_ARTICLE = 7000;
/** Some pages draw themselves only after they have loaded. Less text than this means it is worth waiting a little. */
const BARELY_TEXT = 200;
const DRAW_TIMEOUT_MS = 4000;
/** A page with little text is mostly there to lead somewhere, so its links are worth more than its words. */
const SHORT_ARTICLE = 3000;
const MOST_LINKS = 30;
const FEW_LINKS = 8;
const readability = await readFile(new URL(import.meta.resolve("@mozilla/readability/Readability.js")), "utf8");

type Guard = { allowedUntil: number; blocked: boolean };
export type Window = { page: Page; surface: Surface };
export type Chrome = { openWindow: (slot: number) => Promise<Window>; readPages: (urls: string[]) => Promise<string>; close: () => Promise<void> };
type Options = { chromePath: string; profile: string; headless: boolean; allowedLocal: readonly string[]; screen: { width: number; height: number }; /** Only pages are read in it, so there is nothing to see. */ isUnseen?: boolean; /** Tells what a PDF or another file on the web says. Chrome only shows those, without their text. */ readFile: (url: string) => Promise<string>; onClose: () => void; answerMs?: number };

/** Each task gets its own window, tiled so that they can all be watched at once. */
export function tile(slot: number, { width, height }: Options["screen"]) {
  const [w, h] = [Math.floor(width / 2), Math.floor(height / 2)];
  return { left: (slot % 2) * w, top: Math.floor((slot % 4) / 2) * h, width: w, height: h };
}

async function newWindow(context: BrowserContext): Promise<Page> {
  const first = context.pages()[0] ?? await context.newPage();
  const session = await context.newCDPSession(first);
  const opened = context.waitForEvent("page");
  await session.send("Target.createTarget", { url: "about:blank", newWindow: true });
  await session.detach();
  return opened;
}

/** A tab behind the others, so reading never covers a window the user is watching. */
async function newHiddenTab(context: BrowserContext): Promise<Page> {
  const first = context.pages()[0] ?? await context.newPage();
  const session = await context.newCDPSession(first);
  const opened = context.waitForEvent("page");
  await session.send("Target.createTarget", { url: "about:blank", background: true });
  await session.detach();
  return opened;
}

const SLOW_ONES = ["read", "robotCheck", "facts", "fill", "choose", "attach", "press", "open", "scroll", "circle", "ask", "release"] as const;
function withLimit(surface: Surface, ms: number): Surface {
  const limited = SLOW_ONES.map((name) => [name, (...given: unknown[]) => inTime((surface[name] as (...all: unknown[]) => Promise<unknown>)(...given), ms)]);
  return { ...surface, ...Object.fromEntries(limited) };
}

/** The article on a page, found by the same code as Firefox's reader view. */
async function readArticle(page: Page, url: string, readFile: Options["readFile"]): Promise<string> {
  try {
    const response = await page.goto(url, { timeout: READ_TIMEOUT_MS, waitUntil: "domcontentloaded" });
    if (isFileType(response?.headers()["content-type"])) return await readFile(url);
    const status = response?.status() ?? 0;
    if (status >= 400) return `## ${url}\n(It could not be read: the site answered ${status}${status === 404 ? ", there is no such page" : ""})`;
    await page.waitForTimeout(READ_SETTLE_MS);
    await page.waitForFunction(`(document.body?.innerText.trim().length ?? 0) > ${BARELY_TEXT}`, null, { timeout: DRAW_TIMEOUT_MS }).catch(() => { /* It really is that short. */ });
    const { title, text, links } = await page.evaluate<{ title: string; text: string; links: string[] }>(`(() => {
      const links = new Map();
      for (const link of document.querySelectorAll("a[href]")) {
        const name = link.innerText.replace(/\\s+/g, " ").trim();
        if (link.hostname !== location.hostname || !/^https?:$/.test(link.protocol) || link.pathname === location.pathname || name.length < 3) continue;
        if (!links.has(link.href)) links.set(link.href, name.slice(0, 60));
      }
      const module = {};
      ${readability}
      const article = new Readability(document.cloneNode(true)).parse();
      return { title: article?.title || document.title, text: article?.textContent || document.body?.innerText || "", links: [...links].map(([href, name]) => name + ": " + href) };
    })()`);
    const article = text.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, MAX_ARTICLE);
    const offered = links.slice(0, article.length < SHORT_ARTICLE ? MOST_LINKS : FEW_LINKS).map((link) => `${OFFERED}${link}`);
    return [`## ${title}`, url, article || "(No text)", ...offered].join("\n");
  } catch (cause) {
    if (/download is starting/i.test((cause as Error).message)) return readFile(url);
    return `## ${url}\n(It could not be read: ${(cause as Error).message.split("\n")[0]})`;
  }
}

async function moveWindow(context: BrowserContext, page: Page, bounds: ReturnType<typeof tile> | { windowState: "minimized" }) {
  const session = await context.newCDPSession(page);
  const { windowId } = await session.send("Browser.getWindowForTarget");
  await session.send("Browser.setWindowBounds", { windowId, bounds });
  await session.detach();
}

/** Chrome tells of a file here, so nobody has to look for it in a folder. */
async function expectFrom(page: Page): Promise<WaitForFile> {
  const files: Download[] = [];
  const note = (file: Download) => { files.push(file); };
  page.on("download", note);
  setTimeout(() => page.off("download", note), HEARS_FILES_MS).unref();
  return async (beginsMs, signal) => {
    for (const giveUp = Date.now() + beginsMs; files.length === 0 && Date.now() < giveUp;) { signal?.throwIfAborted(); await page.waitForTimeout(FILE_LOOK_MS); }
    signal?.throwIfAborted();
    const file = files.shift();
    if (!file) return null;
    const path = await file.path();
    const { size } = await stat(path);
    return { name: file.suggestedFilename(), data: size > MAX_FILE ? null : await readFile(path) };
  };
}

function controlPage(page: Page, guard: Guard): Surface {
  const find = (number: number) => page.locator(`[data-kitefall="${Number(number)}"]`);
  const busy = () => page.evaluate(busyIn).catch(() => 0);
  /** Until the page no longer says that it is waiting for its website. */
  const untilAnswered = async (before: number) => {
    await page.waitForTimeout(SETTLE_MS);
    for (const from = Date.now(); Date.now() - from < ANSWERS_WITHIN_MS && await busy() > before;) await page.waitForTimeout(LOOK_MS);
  };
  return {
    async read() {
      await page.waitForLoadState("domcontentloaded", { timeout: ACTION_TIMEOUT_MS }).catch(() => { /* A slow page is still readable. */ });
      return page.evaluate(readPageIn, PRIVATE_WORDS);
    },
    robotCheck: () => page.evaluate(robotCheckIn),
    facts: async (number) => someFacts(await page.evaluate(factsIn, number)),
    async fill(number, text) {
      noProblem(await page.evaluate(pointIn, number));
      // Some calendars only believe what comes with a key.
      const key = { key: "Unidentified", keyCode: 229 };
      await find(number).dispatchEvent("keydown", key, { timeout: ACTION_TIMEOUT_MS });
      await find(number).fill(text, { timeout: ACTION_TIMEOUT_MS });
      await find(number).dispatchEvent("keyup", key, { timeout: ACTION_TIMEOUT_MS });
    },
    async choose(number, option) {
      noProblem(await page.evaluate(pointIn, number));
      noProblem(await page.evaluate<string | void>(`(${chooseIn})(${Number(number)}, ${JSON.stringify(option)})`));
    },
    async attach(file) {
      noProblem(await page.evaluate(pointIn, file.number));
      const before = await busy();
      const { failed, holds } = await page.evaluate(attachIn, file);
      noProblem(failed);
      await untilAnswered(before);
      return holds;
    },
    async press(action, number, isAllowed) {
      noProblem(await page.evaluate(pointIn, number));
      guard.blocked = false;
      guard.allowedUntil = isAllowed ? Date.now() + APPROVAL_LASTS_MS : 0;
      const before = await busy();
      await page.evaluate(catchUploadsIn, number);
      if (action === "click") await find(number).click({ timeout: ACTION_TIMEOUT_MS });
      else await find(number).press("Enter", { timeout: ACTION_TIMEOUT_MS });
      await untilAnswered(before);
      return !guard.blocked;
    },
    expectFile: () => expectFrom(page),
    async open(url) { await page.goto(url, { timeout: PAGE_TIMEOUT_MS, waitUntil: "domcontentloaded" }); },
    scroll: (words = "") => page.evaluate(scrollIn, words),
    async handOver(isUsing) {
      guard.allowedUntil = isUsing ? Infinity : 0;
      if (isUsing) await page.bringToFront();
    },
    async circle(mark) {
      if (mark) await page.evaluate(seekSpotIn, PRIVATE_WORDS);
      return page.evaluate(circleIn, mark);
    },
    async ask(mark) {
      const answered = await page.evaluate(circleIn, mark);
      return typeof answered === "object" ? answered.said : null;
    },
    async release(wasStopped) {
      if (wasStopped) await page.close();
      else { await page.evaluate(circleIn, null); await page.evaluate(clearCursorIn); }
    },
  };
}

/** A real Chrome window with its own profile, so it never touches the user's everyday Chrome. */
export async function openChrome({ chromePath, profile, headless, allowedLocal, screen, isUnseen = false, readFile, onClose, answerMs = ANSWER_MS }: Options): Promise<Chrome> {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless, viewport: headless ? { width: 1200, height: 640 } : null,
    args: [...(isUnseen ? UNSEEN_CHROME_FLAGS : CHROME_FLAGS), "--no-first-run", "--no-default-browser-check"],
  });
  context.on("close", onClose);
  if (isUnseen && !headless && UNSEEN_CHROME_FLAGS.length === 0) await moveWindow(context, context.pages()[0] ?? await context.newPage(), { windowState: "minimized" }).catch((cause: Error) => console.warn("The window for reading stays in sight:", cause.message));
  // One at a time, so two tasks can never be handed each other's window.
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(open: () => Promise<T>): Promise<T> => { const opened = turn.then(open); turn = opened.catch(() => { /* Whoever asked hears about it. */ }); return opened; };
  const guards = new WeakMap<Page, Guard>();

  // The second lock: whatever a button is called, a page can't send a form without a yes.
  await context.route(() => true, async (route) => {
    const request = route.request();
    if (!isPublicUrl(request.url(), allowedLocal) && /^(https?|file):/.test(request.url())) return route.abort("accessdenied");
    if (!request.isNavigationRequest() || request.method() === "GET") return route.continue();
    const guard = guards.get(request.frame().page());
    if (guard && guard.allowedUntil > Date.now()) return route.continue();
    if (guard) guard.blocked = true;
    return route.abort("aborted"); // Leaves the page as it was, so it can still be sent after a yes.
  });

  return {
    async openWindow(slot) {
      const page = await inTurn(() => (headless ? context.newPage() : newWindow(context)));
      if (!headless) await moveWindow(context, page, tile(slot, screen));
      const guard = { allowedUntil: 0, blocked: false };
      guards.set(page, guard);
      page.on("dialog", (dialog) => void dialog.dismiss().catch(() => { /* It closed by itself. */ }));
      return { page, surface: { ...withLimit(controlPage(page, guard), answerMs), list: listWindow(page, (isOpen) => { guard.allowedUntil = isOpen ? Infinity : 0; }, answerMs) } };
    },
    async readPages(urls) {
      return (await Promise.all(urls.map(async (url) => {
        if (isWebFile(url)) return readFile(url);
        const page = await inTurn(() => (headless ? context.newPage() : newHiddenTab(context)));
        page.on("dialog", (dialog) => void dialog.dismiss().catch(() => { /* It closed by itself. */ }));
        return inTime(readArticle(page, url, readFile), answerMs).catch((cause) => `## ${url}\n(It could not be read: ${cause.message})`).finally(() => void page.close().catch(() => { /* It was closed already. */ }));
      }))).join("\n\n");
    },
    close: () => context.close(),
  };
}
