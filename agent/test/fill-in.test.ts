import assert from "node:assert/strict";
import { test } from "node:test";
import { createFillIn } from "../src/fill-in.ts";
import type { ElementFacts } from "../src/gate.ts";

const FIELDS: Record<number, Partial<ElementFacts>> = {
  1: { type: "text", label: "Full name" }, 2: { type: "password", label: "Password" }, 3: { tag: "select", type: "select-one", label: "Select... Woman Man", asks: "Gender" },
  4: { type: "radio", label: "No", asks: "Are you from Pune?" }, 5: { type: "radio", label: "Yes", asks: "Can you join now?", isTicked: true }, 6: { tag: "button", type: "submit", label: "Submit" },
};
function form() {
  const did: string[] = [];
  const say = (how: string, answer: string) => async ({ element, text, option }: Record<string, unknown>) => { did.push([how, element, text ?? option].filter((part) => part !== undefined).join(" ")); return element === 2 ? "This field is private." : answer; };
  const fillIn = createFillIn({
    facts: async (number) => { if (!FIELDS[number]) throw new Error("There is no element with that number now"); return { tag: "input", type: "", label: "", form: null, ...FIELDS[number] }; },
    type: say("type", "Typed."), choose: say("choose", "Chosen."), tick: say("tick", "Done."),
  });
  return { did, fillIn };
}

test("fills every field the way it is filled, in one go", async () => {
  const { did, fillIn } = form();
  const told = await fillIn({ fields: [{ element: 1, name: "Full name", value: "Asha Verma" }, { element: 3, name: "Gender", value: "Woman" }, { element: 4, name: "No", value: "yes" }] });
  assert.deepEqual(did, ["type 1 Asha Verma", "choose 3 Woman", "tick 4"]);
  assert.match(told, /^All 3 are in\./);
});

test("a choice that is ticked already is left as it is", async () => {
  const { did, fillIn } = form();
  assert.match(await fillIn({ fields: [{ element: 5, name: "Yes", value: "yes" }] }), /^All 1 are in|^It is in/);
  assert.deepEqual(did, []);
});

test("one field that can't be filled doesn't stop the others, and is named", async () => {
  const { did, fillIn } = form();
  const told = await fillIn({ fields: [{ element: 2, name: "Password", value: "x" }, { element: 9, name: "Gone", value: "x" }, { element: 1, name: "Full name", value: "Asha" }] });
  assert.deepEqual(did, ["type 2 x", "type 1 Asha"]);
  assert.match(told, /1 of 3 are in[\s\S]*Password: This field is private\.[\s\S]*Gone: There is no element/);
});

test("fields that only take their own suggestions come last, one at a time", async () => {
  const did: number[] = [];
  const fillIn = createFillIn({
    facts: async (number) => ({ tag: "input", type: "text", label: `Field ${number}`, form: null, ...(number < 3 && { suggests: true }) }),
    type: async ({ element }) => { did.push(Number(element)); return Number(element) < 3 ? "Typed. “City” only takes one of its own suggestions. Press the one that fits now: [7] Pune, Maharashtra" : "Typed."; },
    choose: async () => "Chosen.", tick: async () => "Done.",
  });
  const told = await fillIn({ fields: [{ element: 1, name: "City", value: "Pune" }, { element: 2, name: "State", value: "Goa" }, { element: 3, name: "Phone", value: "9000000002" }] });
  assert.deepEqual(did, [3, 1], "the second list would close the first one");
  assert.match(told, /\[7\] Pune, Maharashtra[\s\S]*after that: State[\s\S]*before it is in/);
});

test("never presses a button, and never unticks", async () => {
  const { did, fillIn } = form();
  const told = await fillIn({ fields: [{ element: 6, name: "Submit", value: "yes" }, { element: 5, name: "Yes", value: "no" }] });
  assert.deepEqual(did, []);
  assert.match(told, /Submit: .*click[\s\S]*Yes: /);
});

test("asks for the fields if there are none", async () => {
  assert.match(await form().fillIn({ fields: "all" }), /list/);
  assert.match(await form().fillIn({ fields: [] }), /list/);
});
