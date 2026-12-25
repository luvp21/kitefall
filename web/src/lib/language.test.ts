import { expect, test } from "vitest";
import { replyLanguage } from "./language";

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
