import "server-only";
import { createHash } from "node:crypto";
import { getCache } from "@vercel/functions";

const DAY_SECONDS = 24 * 60 * 60;
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MAX_TRACKED = 5000;

/** What the whole site may use in a day, so that one busy or hostile day cannot use up the credits. */
export const DAILY_LIMITS = { turn: 1200, verdict: 400, cart: 300, listen: 800, speak: 1200, search: 1200, lookup: 40 } as const;
export type Budget = keyof typeof DAILY_LIMITS;
/** About twenty full conversations. */
const DAILY_PER_VISITOR = 300;

const local = new Map<string, number>();

/** Days start at midnight in India. */
const today = (now: number) => new Date(now + INDIA_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Counts one use and says whether it was allowed. The count is shared between servers through Vercel's cache. Two servers
 * can miss each other's latest use, so limits are approximate. If the cache fails, this server's own count still applies.
 */
async function isWithin(name: string, limit: number, now: number): Promise<boolean> {
  const key = `${today(now)}:${name}`;
  const cache = getCache({ namespace: "limits" });
  const shared = await cache.get(key).catch((error: unknown) => {
    console.error("Could not read a shared limit:", error);
    return null;
  });
  const used = Math.max(typeof shared === "number" ? shared : 0, local.get(key) ?? 0);
  if (used >= limit) return false;
  if (local.size >= MAX_TRACKED) local.clear();
  local.set(key, used + 1);
  await cache.set(key, used + 1, { ttl: DAY_SECONDS }).catch((error: unknown) => console.error("Could not save a shared limit:", error));
  return true;
}

export const isWithinDailyLimit = (budget: Budget, now = Date.now()) => isWithin(budget, DAILY_LIMITS[budget], now);

/** Addresses are hashed with the date, so visitors cannot be followed from day to day. */
export function isVisitorWithinDailyLimit(visitor: string, now = Date.now()): Promise<boolean> {
  const id = createHash("sha256").update(`${today(now)}:${visitor}`).digest("hex").slice(0, 32);
  return isWithin(`visitor:${id}`, DAILY_PER_VISITOR, now);
}
