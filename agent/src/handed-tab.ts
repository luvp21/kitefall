import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import type { PageState } from "./batch/ending.ts";
import type { Target } from "./batch/pattern.ts";
import { type Surface, noProblem, someFacts } from "./surface.ts";

const REPLY_TIMEOUT_MS = 30_000;
const PANEL_WAIT_MS = 30_000;
const PANEL_CHECK_MS = 500;

/** A tab in the user's own Chrome that they handed over from the side panel, for one website only. */
export const handedTab = z.object({
  panel: z.string().min(1).max(40), tabId: z.number().int(), site: z.string().max(300).regex(/^https?:\/\/[^/]+$/),
});
export type HandedTab = z.infer<typeof handedTab>;
export type Order = { id: string; tabId: number; site: string; name: string; args: unknown[] };
type Reply = { id: string; value?: unknown; problem?: string };

const elementFacts = z.object({ tag: z.string(), type: z.string(), label: z.string(), form: z.object({ isSearch: z.boolean(), fields: z.number(), empty: z.array(z.string()).optional(), written: z.number().optional() }).nullable() }).nullable();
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

/** Chrome derives an extension's ID from its public key, so no other extension can pass as ours. */
export async function extensionId(): Promise<string> {
  const { key } = z.object({ key: z.string() }).parse(JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8")));
  const digest = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
  return [...digest].map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16))).join("");
}

/** Lets a task work on a handed-over tab by sending orders to the side panel and waiting for its replies. */
export function createBridge(tellPanel: (panel: string, order: Order) => boolean, { panelWaitMs = PANEL_WAIT_MS, replyTimeoutMs = REPLY_TIMEOUT_MS } = {}) {
  const waiting = new Map<string, (reply: Reply) => void>();

  async function deliver({ panel, tabId, site }: HandedTab, waitMs: number, signal: AbortSignal | undefined, name: string, args: unknown[]): Promise<unknown> {
    signal?.throwIfAborted();
    const id = crypto.randomUUID();
    const reply = new Promise<Reply>((resolve) => { waiting.set(id, resolve); });
    const answered = new AbortController();
    const timer = AbortSignal.any([answered.signal, ...(signal ? [signal] : [])]);
    const giveUp = Date.now() + waitMs;
    try {
      while (!tellPanel(panel, { id, tabId, site, name, args })) {
        if (Date.now() >= giveUp) throw new Error("The side panel is closed, so the tab can't be reached");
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

  const sender = (tab: HandedTab, signal?: AbortSignal) => (name: string, ...args: unknown[]) => deliver(tab, panelWaitMs, signal, name, args);
  const openIn = (tab: HandedTab, send: ReturnType<typeof sender>) => async (url: string) => {
    if (new URL(url).origin !== tab.site) throw new Error(`Only ${tab.site} was handed over`);
    await send("open", url);
  };

  return {
    reply(answer: Reply): boolean {
      const resolve = waiting.get(answer.id);
      resolve?.(answer);
      return Boolean(resolve);
    },
    /** Once the signal says stop, no further order reaches the tab. */
    controlTab(tab: HandedTab, signal?: AbortSignal): Surface {
      const send = sender(tab, signal);
      return {
        read: async () => z.string().parse(await send("read")),
        facts: async (number) => someFacts(elementFacts.parse(await send("facts", number))),
        fill: async (number, text) => noProblem(problem.parse(await send("fill", number, text))),
        choose: async (number, option) => noProblem(problem.parse(await send("choose", number, option))),
        press: async (action, number, isAllowed) => {
          const { wasSent, failed } = z.object({ wasSent: z.boolean(), failed: problem }).parse(await send("press", number, action, isAllowed));
          noProblem(failed);
          return wasSent;
        },
        open: openIn(tab, send),
        scroll: async () => { await send("scroll"); },
        handOver: async (isUsing) => { if (isUsing) await send("show"); },
        release: async () => { await deliver(tab, 0, undefined, "clear", []); },
      };
    },
    /** The same tab, for typing a list into it the way the user showed. */
    typeInTab(tab: HandedTab, signal?: AbortSignal): RowPage {
      const send = sender(tab, signal);
      return {
        find: async (target) => foundPlace.parse(await send("find", target)),
        put: async (action, value, isQuick) => problem.parse(await send("put", action, value, isQuick)) ?? null,
        tap: async (action, isQuick) => problem.parse(await send("tap", action, isQuick)) ?? null,
        state: async () => pageState.parse(await send("state")),
        open: openIn(tab, send),
        clear: async () => { await deliver(tab, 0, undefined, "clear", []); },
      };
    },
  };
}
export type Bridge = ReturnType<typeof createBridge>;
