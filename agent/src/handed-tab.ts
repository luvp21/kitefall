import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import type { PageState } from "./batch/ending.ts";
import type { Target } from "./batch/pattern.ts";
import { expectIn } from "./saved-file.ts";
import { type Surface, noProblem, someFacts } from "./surface.ts";

const REPLY_TIMEOUT_MS = 30_000;
const PANEL_WAIT_MS = 30_000;
const PANEL_CHECK_MS = 500;

/** A tab in the user's own Chrome that they handed over from the side panel, for one website only. */
export const handedTab = z.object({
  panel: z.string().min(1).max(40), tabId: z.number().int(), site: z.string().max(300).regex(/^https?:\/\/[^/]+$/),
});
export type HandedTab = z.infer<typeof handedTab>;
/** The name under which orders reach the user's own Chrome, next to the side panels. */
export const EVERYDAY = "everyday";
/** `site` is null in a window Kitefall opened in the user's Chrome, as that one was not handed over for one website. */
export type Order = { id: string; tabId: number; site: string | null; name: string; args: unknown[] };
type Place = Omit<HandedTab, "site"> & { site: string | null };
export type Send = (name: string, ...args: unknown[]) => Promise<unknown>;
const robotCheck = z.enum(["page", "box", "letters"]).nullable();
const circled = z.enum(["open", "clear", "done"]);
const MOST_SAID = 500;
type Reply = { id: string; value?: unknown; problem?: string };

const elementFacts = z.object({ tag: z.string(), type: z.string(), label: z.string(), alike: z.array(z.string()).optional(), asks: z.string().optional(), isTicked: z.boolean().optional(), isOff: z.boolean().optional(), suggests: z.boolean().optional(), part: z.string().optional(), upload: z.object({ takes: z.string(), says: z.string(), isMany: z.boolean() }).optional(), form: z.object({ isSearch: z.boolean(), fields: z.number(), empty: z.array(z.string()).optional(), written: z.number().optional(), submit: z.string().optional(), about: z.string().optional(), asks: z.array(z.string()).optional() }).nullable() }).nullable();
const problem = z.string().nullish();

const foundPlace = z.object({ value: z.string(), isTicked: z.boolean(), options: z.array(z.string()) }).nullable();
const pageState = z.object({ path: z.string(), page: z.number(), typed: z.number(), notices: z.array(z.string()), invalid: z.string() });
export type Found = z.infer<typeof foundPlace>;
/** A page that a list is typed into. A place is found first, and what comes next happens there. What went wrong comes back as words. */
export type RowPage = {
  find: (target: Target) => Promise<Found>;
  put: (action: "fill" | "choose", value: string, isQuick: boolean) => Promise<string | null>;
  tap: (action: "click" | "enter", isQuick: boolean) => Promise<string | null>;
  state: () => Promise<PageState>;
  open: (url: string) => Promise<void>;
  clear: () => Promise<void>;
};

const readManifest = async () => z.object({ key: z.string(), version: z.string() }).parse(JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8")));
/** The one in the folder here. Chrome goes on with an older one until it is told to look again. */
export const extensionVersion = async () => (await readManifest()).version;
/** Chrome derives an extension's ID from its public key, so no other extension can pass as ours. */
export async function extensionId(): Promise<string> {
  const { key } = await readManifest();
  const digest = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
  return [...digest].map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16))).join("");
}

/** What an agent can do on a page through the extension. */
export const surfaceBy = (send: Send): Omit<Surface, "open" | "release"> => ({
  read: async () => z.string().parse(await send("read")),
  robotCheck: async () => robotCheck.parse(await send("robot")),
  facts: async (number) => someFacts(elementFacts.parse(await send("facts", number))),
  fill: async (number, text) => noProblem(problem.parse(await send("fill", number, text))),
  choose: async (number, option) => noProblem(problem.parse(await send("choose", number, option))),
  attach: async (file) => {
    const { failed, holds } = z.object({ failed: problem, holds: z.array(z.string()) }).parse(await send("attach", file));
    noProblem(failed);
    return holds;
  },
  press: async (action, number, isAllowed) => {
    const { wasSent, failed } = z.object({ wasSent: z.boolean(), failed: problem }).parse(await send("press", number, action, isAllowed));
    noProblem(failed);
    return wasSent;
  },
  scroll: async (words = "") => await send("scroll", words) !== false,
  stay: async () => { await send("stay"); },
  handOver: async (isUsing) => { if (isUsing) await send("show"); },
  circle: async (mark) => circled.parse(await send("circle", mark)),
  ask: async (mark) => z.string().max(MOST_SAID).nullable().parse(await send("ask", mark)),
});
/** The same page, for typing a list into it the way it was shown. */
export const rowPageBy = (send: Send): Omit<RowPage, "open" | "clear"> => ({
  find: async (target) => foundPlace.parse(await send("find", target)),
  put: async (action, value, isQuick) => problem.parse(await send("put", action, value, isQuick)) ?? null,
  tap: async (action, isQuick) => problem.parse(await send("tap", action, isQuick)) ?? null,
  state: async () => pageState.parse(await send("state")),
});

/** Lets a task work on a handed-over tab by sending orders to the side panel and waiting for its replies. */
export function createBridge(tellPanel: (panel: string, order: Order) => boolean, { panelWaitMs = PANEL_WAIT_MS, replyTimeoutMs = REPLY_TIMEOUT_MS, downloads = join(homedir(), "Downloads") } = {}) {
  const waiting = new Map<string, (reply: Reply) => void>();

  async function deliver({ panel, tabId, site }: Place, waitMs: number, signal: AbortSignal | undefined, name: string, args: unknown[]): Promise<unknown> {
    signal?.throwIfAborted();
    const id = crypto.randomUUID();
    const reply = new Promise<Reply>((resolve) => { waiting.set(id, resolve); });
    const answered = new AbortController();
    const timer = AbortSignal.any([answered.signal, ...(signal ? [signal] : [])]);
    const giveUp = Date.now() + waitMs;
    try {
      while (!tellPanel(panel, { id, tabId, site, name, args })) {
        if (Date.now() >= giveUp) throw new Error(panel === EVERYDAY ? "The user's Chrome can't be reached now" : "The side panel is closed, so the tab can't be reached");
        await wait(PANEL_CHECK_MS, undefined, { signal });
      }
      const { value, problem: failed } = await Promise.race([reply, wait(replyTimeoutMs, { id, problem: "The tab did not answer" } as Reply, { signal: timer })]);
      noProblem(failed);
      return value;
    } finally {
      waiting.delete(id);
      answered.abort();
    }
  }

  const sender = (tab: Place, signal?: AbortSignal): Send => (name, ...args) => deliver(tab, panelWaitMs, signal, name, args);
  const openIn = (tab: HandedTab, send: Send) => async (url: string) => {
    if (new URL(url).origin !== tab.site) throw new Error(`Only ${tab.site} was handed over`);
    await send("open", url);
  };

  return {
    reply(answer: Reply): boolean {
      const resolve = waiting.get(answer.id);
      resolve?.(answer);
      return Boolean(resolve);
    },
    /** Orders for a tab, for whoever builds something of their own on it. */
    sender,
    /** Once the signal says stop, no further order reaches the tab. */
    controlTab(tab: HandedTab, signal?: AbortSignal): Surface {
      const send = sender(tab, signal);
      return { ...surfaceBy(send), expectFile: () => expectIn(downloads), open: openIn(tab, send), release: async () => { await deliver(tab, 0, undefined, "clear", []); } };
    },
    /** The same tab, for typing a list into it the way the user showed. */
    typeInTab(tab: HandedTab, signal?: AbortSignal): RowPage {
      const send = sender(tab, signal);
      return { ...rowPageBy(send), open: openIn(tab, send), clear: async () => { await deliver(tab, 0, undefined, "clear", []); } };
    },
  };
}
export type Bridge = ReturnType<typeof createBridge>;
