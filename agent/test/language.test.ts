import assert from "node:assert/strict";
import { test } from "node:test";
import { languageOf } from "../src/language.ts";

test("answers in the language the user wrote in", () => {
  for (const said of ["I want to follow Andrej Karpathy to learn AI/ML, so open his 5 beginner videos and do notes from the first", "Book a table to me", "Compare laptops under 50k", "Résumé update"]) assert.equal(languageOf(said), "English", said);
  for (const said of ["Karpathy ke 5 video khol do order mein", "resume bhejna hai", "form bhar do", "मुझे नोट्स चाहिए", "https://youtu.be/VMj-3S1tku0 is video ke notes bana do", "yaar laptop"]) assert.equal(languageOf(said), "Hinglish", said);
  assert.match(languageOf("எனக்கு குறிப்புகள் வேண்டும்"), /language of the task/);
});
