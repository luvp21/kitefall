import { type BrowserContext, type Page, chromium } from "playwright-core";
import { chooseIn, clearCursorIn, factsIn, pointIn, readPageIn, scrollIn } from "../extension/inpage.js";
import { isPublicUrl } from "./gate.ts";
import { type Surface, noProblem, someFacts } from "./surface.ts";

const APPROVAL_LASTS_MS = 8000;
const ACTION_TIMEOUT_MS = 6000;
const PAGE_TIMEOUT_MS = 25_000;
const SETTLE_MS = 600;

type Guard = { allowedUntil: number; blocked: boolean };
export type Window = { page: Page; surface: Surface };
export type Chrome = { openWindow: (slot: number) => Promise<Window>; close: () => Promise<void> };
type Options = { chromePath: string; profile: string; headless: boolean; allowedLocal: readonly string[]; screen: { width: number; height: number }; onClose: () => void };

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

async function moveWindow(context: BrowserContext, page: Page, bounds: ReturnType<typeof tile>) {
  const session = await context.newCDPSession(page);
  const { windowId } = await session.send("Browser.getWindowForTarget");
  await session.send("Browser.setWindowBounds", { windowId, bounds });
  await session.detach();
}

function controlPage(page: Page, guard: Guard): Surface {
  const find = (number: number) => page.locator(`[data-kitefall="${Number(number)}"]`);
  return {
    async read() {
      await page.waitForLoadState("domcontentloaded", { timeout: ACTION_TIMEOUT_MS }).catch(() => { /* A slow page is still readable. */ });
      return page.evaluate(readPageIn);
    },
    facts: async (number) => someFacts(await page.evaluate(factsIn, number)),
    async fill(number, text) {
      noProblem(await page.evaluate(pointIn, number));
      await find(number).fill(text, { timeout: ACTION_TIMEOUT_MS });
    },
    async choose(number, option) {
      noProblem(await page.evaluate(pointIn, number));
      noProblem(await page.evaluate<string | void>(`(${chooseIn})(${Number(number)}, ${JSON.stringify(option)})`));
    },
    async press(action, number, isAllowed) {
      noProblem(await page.evaluate(pointIn, number));
      guard.blocked = false;
      guard.allowedUntil = isAllowed ? Date.now() + APPROVAL_LASTS_MS : 0;
      if (action === "click") await find(number).click({ timeout: ACTION_TIMEOUT_MS });
      else await find(number).press("Enter", { timeout: ACTION_TIMEOUT_MS });
      await page.waitForTimeout(SETTLE_MS);
      return !guard.blocked;
    },
    async open(url) { await page.goto(url, { timeout: PAGE_TIMEOUT_MS, waitUntil: "domcontentloaded" }); },
    scroll: () => page.evaluate(scrollIn),
    async handOver(isUsing) {
      guard.allowedUntil = isUsing ? Infinity : 0;
      if (isUsing) await page.bringToFront();
    },
    async release(wasStopped) {
      if (wasStopped) await page.close();
      else await page.evaluate(clearCursorIn);
    },
  };
}

/** A real Chrome window with its own profile, so it never touches the user's everyday Chrome. */
export async function openChrome({ chromePath, profile, headless, allowedLocal, screen, onClose }: Options): Promise<Chrome> {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless, viewport: headless ? { width: 1200, height: 640 } : null,
    args: ["--ozone-platform=x11", "--no-first-run", "--no-default-browser-check"],
  });
  context.on("close", onClose);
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
      const page = headless ? await context.newPage() : await newWindow(context);
      if (!headless) await moveWindow(context, page, tile(slot, screen));
      const guard = { allowedUntil: 0, blocked: false };
      guards.set(page, guard);
      page.on("dialog", (dialog) => void dialog.dismiss().catch(() => { /* It closed by itself. */ }));
      return { page, surface: controlPage(page, guard) };
    },
    close: () => context.close(),
  };
}
