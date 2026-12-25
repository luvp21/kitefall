import { expect, test } from "vitest";
import { isHinglish, replyLanguage } from "./language";

const said = (...lines: string[]) => lines.map((content) => ({ role: "user", content }));

test("answers English in English", () => {
  expect(replyLanguage(said("I want to buy a Sony camera", "no hurry"))).toContain("English");
});
test("stays in Hinglish when one short answer has no Hindi words", () => {
  expect(replyLanguage(said("mujhe earphone lena hai", "office calls"))).toContain("Hinglish");
});
test("keeps the shopper's own script", () => {
  expect(replyLanguage(said("मुझे जूते चाहिए"))).toContain("same language and script");
});
test("only Hindi written in Latin letters counts as Hinglish", () => {
  expect(isHinglish("Thoda ruk jao, abhi jaldi nahi hai.")).toBe(true);
  expect(isHinglish("Go ahead and buy it.")).toBe(false);
  expect(isHinglish("थोड़ा रुक जाओ")).toBe(false);
});
