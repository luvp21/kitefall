import assert from "node:assert/strict";
import { test } from "node:test";
import { isWrittenIn, languageOf, withoutDashes } from "../src/language.ts";

test("answers in the language the user wrote in", () => {
  for (const said of ["I want to follow Andrej Karpathy to learn AI/ML, so open his 5 beginner videos and do notes from the first", "Book a table to me", "Compare laptops under 50k", "Résumé update"]) assert.equal(languageOf(said), "English", said);
  for (const said of ["Karpathy ke 5 video khol do order mein", "resume bhejna hai", "form bhar do", "मुझे नोट्स चाहिए", "https://youtu.be/VMj-3S1tku0 is video ke notes bana do", "yaar laptop"]) assert.equal(languageOf(said), "Hinglish", said);
  assert.equal(languageOf("எனக்கு குறிப்புகள் வேண்டும்"), "Tamil");
  assert.equal(languageOf("मला नोट्स पाहिजे"), "Marathi");
});

test("the model's guess only counts where the letters can't tell", () => {
  assert.equal(languageOf("enakku notes venum", "Tamil"), "Tamil");
  assert.equal(languageOf("Compare laptops under 50k", "Hinglish"), "English");
  assert.equal(languageOf("resume bhejna hai", "English"), "Hinglish");
  assert.equal(languageOf("2450 rupees pe 18% GST kitna hoga?", "Hinglish"), "Hinglish");
  assert.equal(languageOf("resume bhejna hai", "Hinglish"), "Hinglish");
  assert.equal(languageOf("Find me a flat near Koramangala", "Hinglish"), "English");
});

test("knows whether a line can be read out in a language", () => {
  assert.equal(isWrittenIn("English", "Three jobs are done."), true);
  assert.equal(isWrittenIn("English", "तीन काम हो गए।"), false);
  assert.equal(isWrittenIn("Hinglish", "Teen kaam ho gaye."), false);
  assert.equal(isWrittenIn("Hinglish", "Form तैयार है।"), true);
  assert.equal(isWrittenIn("Tamil", "மூன்று வேலை முடிந்தது."), true);
  assert.equal(isWrittenIn("Tamil", "Three jobs are done."), false);
});

test("a long dash becomes a comma, but not after a full stop", () => {
  assert.equal(withoutDashes("Many more together. — Asha"), "Many more together. Asha");
  assert.equal(withoutDashes("One idea — kept short"), "One idea, kept short");
});
