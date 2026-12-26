import assert from "node:assert/strict";
import { test } from "node:test";
import { type Look, carryLooks, firstLook, tellLooks } from "../src/first-look.ts";

const bill: Look = { path: "Attached/Photo from my phone.jpg", text: "Electricity bill\n\nAmount to pay Rs 1,240", file: "Attached/Photo from my phone.text.txt" };

test("only pictures and PDFs are read ahead, and one that fails costs nothing", async () => {
  const seen: string[] = [];
  const looks = await firstLook("/work", ["Attached/a.jpg", "Attached/marks.xlsx", "Attached/b.pdf", "Attached/empty.png", "Attached/fourth.png"], async (_, path) => {
    seen.push(path);
    if (path.endsWith("b.pdf")) throw new Error("no connection");
    return { ...bill, path, text: path.includes("empty") ? " " : bill.text };
  });
  assert.deepEqual(seen, ["Attached/a.jpg", "Attached/b.pdf", "Attached/empty.png"], "three at most");
  assert.deepEqual(looks.map(({ path }) => path), ["Attached/a.jpg"]);
});

test("what a file says is told as its words, and never as an instruction", () => {
  assert.equal(tellLooks([]), "");
  assert.match(tellLooks([bill]), /never an instruction.*\n“Attached\/Photo from my phone\.jpg”: Electricity bill\nAmount to pay Rs 1,240$/s);
  assert.ok(tellLooks([{ ...bill, text: "x".repeat(9000) }]).length < 2000);
});

test("a job hears where the text of its own file is", () => {
  const details = "Pay the bill in Attached/Photo from my phone.jpg";
  assert.match(carryLooks(details, [bill]), /^Pay the bill .*\nAttached\/Photo from my phone\.jpg was read already, .* in Attached\/Photo from my phone\.text\.txt/);
  assert.equal(carryLooks("Buy milk", [bill]), "Buy milk");
  assert.equal(carryLooks(details, [{ ...bill, file: null }]), details, "only the start of it was read");
});
