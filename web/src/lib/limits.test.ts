import { expect, test } from "vitest";
import { DAILY_LIMITS, isVisitorWithinDailyLimit, isWithinDailyLimit } from "./limits";

const NOON = Date.parse("2026-01-10T06:30:00Z");
const NEXT_DAY = NOON + 24 * 60 * 60 * 1000;

test("stops at the daily limit and starts again the next day", async () => {
  for (let used = 0; used < DAILY_LIMITS.lookup; used += 1) expect(await isWithinDailyLimit("lookup", NOON)).toBe(true);
  expect(await isWithinDailyLimit("lookup", NOON)).toBe(false);
  expect(await isWithinDailyLimit("lookup", NEXT_DAY)).toBe(true);
});

test("keeps each service's limit separate", async () => expect(await isWithinDailyLimit("cart", NOON)).toBe(true));

test("limits one visitor without affecting another", async () => {
  for (let used = 0; used < 300; used += 1) await isVisitorWithinDailyLimit("203.0.113.1", NOON);
  expect(await isVisitorWithinDailyLimit("203.0.113.1", NOON)).toBe(false);
  expect(await isVisitorWithinDailyLimit("203.0.113.2", NOON)).toBe(true);
});
