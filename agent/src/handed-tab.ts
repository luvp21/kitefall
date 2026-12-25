import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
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

const elementFacts = z.object({ tag: z.string(), type: z.string(), label: z.string(), form: z.object({ isSearch: z.boolean(), fields: z.number() }).nullable() }).nullable();
const problem = z.string().nullish();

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

  return {
    reply(answer: Reply): boolean {
      const resolve = waiting.get(answer.id);
      resolve?.(answer);
      return Boolean(resolve);
    },
    /** Once the signal says stop, no further order reaches the tab. */
    controlTab(tab: HandedTab, signal?: AbortSignal): Surface {
      const send = (name: string, ...args: unknown[]) => deliver(tab, panelWaitMs, signal, name, args);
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
        open: async (url) => {
          if (new URL(url).origin !== tab.site) throw new Error(`Only ${tab.site} was handed over`);
          await send("open", url);
        },
        scroll: async () => { await send("scroll"); },
        handOver: async (isUsing) => { if (isUsing) await send("show"); },
        release: async () => { await deliver(tab, 0, undefined, "clear", []); },
      };
    },
  };
}
export type Bridge = ReturnType<typeof createBridge>;
