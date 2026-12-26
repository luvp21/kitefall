import { expect, test } from "vitest";
import { sagAt, sagInPixels } from "../src/lib/sag";
import { headlineOn } from "../src/lib/year";

test("the thread is lowest under what weighs most, and level once everything is cut", () => {
  expect(sagAt([{ at: 50, weight: 1 }])).toEqual([25]);
  const [left, middle, right] = sagAt([{ at: 25, weight: 1 }, { at: 50, weight: 3 }, { at: 75, weight: 1 }]);
  expect(middle).toBeGreaterThan(left);
  expect(left).toBeCloseTo(right);
  expect(sagAt([{ at: 25, weight: 0 }, { at: 75, weight: 0 }])).toEqual([0, 0]);
});

test("cutting one lifts the line, and it never hangs lower than it may", () => {
  const full = [{ at: 20, weight: 2 }, { at: 60, weight: 1 }];
  const [before, after] = [sagInPixels(full, full, 60), sagInPixels([{ at: 20, weight: 0 }, full[1]], full, 60)];
  expect(Math.max(...before)).toBe(60);
  expect(after[1]).toBeLessThan(before[1]);
});

test("the headline follows the season in India", () => {
  expect(headlineOn(new Date("2026-12-26T06:00:00Z"))).toEqual({ text: "Don’t carry it into 2027", next: 2027 });
  expect(headlineOn(new Date("2026-12-31T19:00:00Z")).text).toBe("What did you carry into 2027?");
  expect(headlineOn(new Date("2027-06-10T06:00:00Z")).text).toBe("What have you been putting off?");
});
