import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { asShown } from "./batch/own-window.ts";
import type { ShownStep } from "./batch/pattern.ts";
import { type Bridge, EVERYDAY, type Order, type Send, rowPageBy, surfaceBy } from "./handed-tab.ts";
import { expectIn } from "./saved-file.ts";
import type { Surface } from "./surface.ts";

/** Shorter than the 30 seconds after which Chrome puts an extension to sleep. */
const HOLD_MS = 20_000;
/** Between two questions for orders. */
const GAP_MS = 5000;
/** Chrome may just be a moment late. After this it is probably closed. */
const PATIENCE_MS = 5000;
const OPENS_WITHIN_MS = 30_000;
const LOOK_MS = 250;
const BOARD_WITHIN_MS = 2000;
const PICTURE_EVERY_MS = 2500;
const DATA_URL = "data:image/jpeg;base64,";

type Options = { bridge: () => Pick<Bridge, "sender">; /** Starts the user's Chrome. */ launch: () => Promise<void>; holdMs?: number; gapMs?: number; patienceMs?: number; opensWithinMs?: number; /** Where their Chrome saves files. */ downloads?: string };
type Noted = { tabId: number; step?: ShownStep; saw?: string };
/** `tabId` is the tab it began with, which is its name from then on. */
export type EverydayTab = { tabId: number; surface: Surface; picture: (mayComeForward?: boolean) => Promise<Buffer | null> };

/** Tabs in the Chrome the user already uses and is signed in to. The extension there asks for orders, so nothing has to be open to the outside. */
export function createEveryday({ bridge, launch, holdMs = HOLD_MS, gapMs = GAP_MS, patienceMs = PATIENCE_MS, opensWithinMs = OPENS_WITHIN_MS, downloads = join(homedir(), "Downloads") }: Options) {
  let queue: readonly Order[] = [];
  let wake: (() => void) | null = null;
  let seenAt = -Infinity;
  let isOff = false;
  let isNewest = true;
  const listeners = new Map<number, (noted: Noted) => void>();
  const isHere = () => wake !== null || Date.now() - seenAt < gapMs;
  const isHereWithin = async (ms: number, signal?: AbortSignal) => {
    for (const giveUp = Date.now() + ms; !isHere() && Date.now() < giveUp;) { signal?.throwIfAborted(); await new Promise((done) => setTimeout(done, LOOK_MS)); }
    return isHere();
  };

  return {
    isHere,
    /** The extension says which one it is each time it asks. The first ones said nothing. */
    met(is: boolean) { isNewest = is; },
    isOld: () => isHere() && !isNewest,
    /** The extension asks for orders. It gets them at once, or an empty list after a while. If it is gone by then, they wait for the next time it asks. */
    async poll(gone?: AbortSignal): Promise<readonly Order[]> {
      wake?.();
      isOff = false;
      if (queue.length === 0) {
        await new Promise<void>((done) => {
          const finish = () => { clearTimeout(timer); gone?.removeEventListener("abort", finish); if (wake === finish) wake = null; done(); };
          const timer = setTimeout(finish, holdMs);
          gone?.addEventListener("abort", finish, { once: true });
          wake = finish;
        });
      }
      if (gone?.aborted || isOff) return [];
      seenAt = Date.now();
      const orders = queue;
      queue = [];
      return orders;
    },
    /** It was switched off, so nothing is on its way there any more. */
    leave() { isOff = true; seenAt = -Infinity; queue = []; wake?.(); },
    tell(order: Order): boolean {
      if (!isHere()) return false;
      queue = [...queue, order];
      wake?.();
      return true;
    },
    noted: (noted: Noted) => listeners.get(noted.tabId)?.(noted),
    /** Waits for the user's Chrome, and starts it if it is closed. False if it can't be reached. */
    async reach(signal?: AbortSignal): Promise<boolean> {
      if (await isHereWithin(patienceMs, signal)) return true;
      await launch().catch((cause) => console.warn("The user's Chrome could not be started:", cause.message));
      return isHereWithin(opensWithinMs, signal);
    },
    /** A tab in a window that is open already. It stays behind the others while the user is busy there. `left` is the tab of an earlier job to go on in, if it is still open. */
    async openTab(isUserBusy: boolean, signal?: AbortSignal, left: number | null = null): Promise<EverydayTab> {
      const isStillOpen = left !== null && await bridge().sender({ panel: EVERYDAY, tabId: left, site: null }, signal)("read").then(() => true, () => false);
      const tabId = isStillOpen ? left : z.number().int().parse(await bridge().sender({ panel: EVERYDAY, tabId: 0, site: null }, signal)("new", isUserBusy));
      const send = bridge().sender({ panel: EVERYDAY, tabId, site: null }, signal);
      const last = bridge().sender({ panel: EVERYDAY, tabId, site: null });
      return { tabId, surface: { ...surfaceBy(send), isTheirs: true, expectFile: () => expectIn(downloads), open: async (url) => { await send("open", url); }, release: async (wasStopped) => { await last(wasStopped ? "close" : "rest"); }, list: listIn(tabId, send, signal) }, picture: pictureBy(last) };
    },
    /** Brings the board to the front in the Chrome they use. False if that Chrome isn't there or doesn't answer soon. */
    async showBoard(): Promise<boolean> {
      if (!isHere() || !isNewest) return false;
      return bridge().sender({ panel: EVERYDAY, tabId: 0, site: null }, AbortSignal.timeout(BOARD_WITHIN_MS))("board").then(() => true, () => false);
    },
    /** Opens pages for the user to look at. `tabId` is the tab of the job that found them, if it had one. */
    async openPages(urls: readonly string[], tabId: number | null) { await bridge().sender({ panel: EVERYDAY, tabId: tabId ?? 0, site: null })("pages", urls); },
  };

  /** Chrome allows two pictures a second, and up to four jobs share them. */
  function pictureBy(send: Send) {
    let takenAt = 0;
    return async (mayComeForward = false) => {
      if (!mayComeForward && Date.now() - takenAt < PICTURE_EVERY_MS) return null;
      takenAt = Date.now();
      const data = z.string().startsWith(DATA_URL).nullable().parse(await send("picture", mayComeForward));
      return data === null ? null : Buffer.from(data.slice(DATA_URL.length), "base64");
    };
  }

  function listIn(tabId: number, send: Send, signal?: AbortSignal): Surface["list"] {
    return {
      async watch() {
        let notes: readonly { step?: ShownStep; saw?: string; at: number }[] = [];
        listeners.set(tabId, ({ step, saw }) => { if (step || saw) notes = [...notes, { step, saw, at: Date.now() }]; });
        await send("watch");
        return {
          shown: async () => asShown(notes, z.object({ path: z.string() }).parse(await send("state")).path),
          stop: async () => { listeners.delete(tabId); await send("unwatch"); },
        };
      },
      typeIn(site) {
        // The rows were shown on this website, so none of them can end up on another one.
        const onSite = bridge().sender({ panel: EVERYDAY, tabId, site }, signal);
        return { ...rowPageBy(onSite), open: async (url) => { await onSite("open", url); }, clear: async () => { await send("clear"); } };
      },
    };
  }
}
export type Everyday = ReturnType<typeof createEveryday>;
