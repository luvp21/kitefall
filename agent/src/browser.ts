import { type BrowserContext, type Page, chromium } from "playwright-core";
import { isPublicUrl } from "./gate.ts";

const APPROVAL_LASTS_MS = 8000;

export type Tab = {
  page: Page;
  /** Lets forms be sent for a few seconds after a yes, or until `false` while the user is using the window. */
  allowSending: (isAllowed: "briefly" | boolean) => void;
  /** True once if the page tried to send a form without a yes. */
  takeBlocked: () => boolean;
};
export type Chrome = { openTab: (slot: number) => Promise<Tab>; close: () => Promise<void> };
type Options = { chromePath: string; profile: string; headless: boolean; allowedLocal: readonly string[]; screen: { width: number; height: number }; onClose: () => void };

/** Each task gets its own window, tiled so that they can all be watched at once. */
export function tile(slot: number, { width, height }: Options["screen"]) {
  const [w, h] = [Math.floor(width / 2), Math.floor(height / 2)];
  return { left: (slot % 2) * w, top: Math.floor((slot % 4) / 2) * h, width: w, height: h };
}

async function openWindow(context: BrowserContext): Promise<Page> {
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

/** A real Chrome window with its own profile, so it never touches the user's everyday Chrome. */
export async function openChrome({ chromePath, profile, headless, allowedLocal, screen, onClose }: Options): Promise<Chrome> {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless, viewport: headless ? { width: 1200, height: 900 } : null,
    args: ["--ozone-platform=x11", "--no-first-run", "--no-default-browser-check"],
  });
  context.on("close", onClose);
  const guards = new WeakMap<Page, { allowedUntil: number; blocked: boolean }>();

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
    async openTab(slot) {
      const page = headless ? await context.newPage() : await openWindow(context);
      if (!headless) await moveWindow(context, page, tile(slot, screen));
      const guard = { allowedUntil: 0, blocked: false };
      guards.set(page, guard);
      page.on("dialog", (dialog) => void dialog.dismiss().catch(() => { /* It closed by itself. */ }));
      return {
        page,
        allowSending: (isAllowed) => { guard.allowedUntil = isAllowed === "briefly" ? Date.now() + APPROVAL_LASTS_MS : isAllowed ? Infinity : 0; },
        takeBlocked: () => { const { blocked } = guard; guard.blocked = false; return blocked; },
      };
    },
    close: () => context.close(),
  };
}
