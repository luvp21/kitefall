import assert from "node:assert/strict";
import { test } from "node:test";
import { readBack, tellLost, withPut, showPuts } from "../src/read-back.ts";

const page = `URL: http://course.example/
Things you can use:
[1] input Full name (has: "Ravi Das")
[2] input Phone (has: "98765 43210")
[3] select State (chosen: "Assam", options: Assam, Bihar)
[4] input City (has: "")
[5] input Row (has: "a")
[6] input Row (has: "b")`;

test("finds what the page holds and what it lost", () => {
  const { held, lost } = readBack(page, [{ label: "Full name", value: "Ravi Das" }, { label: "Phone", value: "9876543210" }, { label: "State", value: "Assam" }, { label: "City", value: "Guwahati" }]);
  assert.deepEqual(held.map(({ label }) => label), ["Full name", "Phone", "State"], "spaces the page adds don't matter");
  assert.deepEqual(lost, [{ label: "City", value: "Guwahati", now: "" }]);
  assert.match(tellLost(lost), /City: you typed "Guwahati", it holds ""/);
});

test("says nothing about fields that are gone or share a name", () => {
  assert.deepEqual(readBack(page, [{ label: "Pincode", value: "781001" }, { label: "Row", value: "a" }]), { held: [], lost: [] });
});

test("only the last thing typed into a field counts", () => {
  const puts = withPut(withPut([], { label: "Full name", value: "Ravi" }), { label: "Full name", value: "Ravi Das" });
  assert.deepEqual(readBack(page, puts).lost, []);
});

test("a dropdown without a name of its own is found by its question", () => {
  const line = `[6] select Select... Woman Man (chosen: "Woman", options: Select... | Woman | Man) (answers: Gender)`;
  assert.deepEqual(readBack(line, [{ label: "Gender", value: "Woman" }]), { held: [{ label: "Gender", value: "Woman" }], lost: [] });
  assert.equal(readBack(line, [{ label: "Gender", value: "Man" }]).lost.length, 1);
});

test("a question shows both travellers, but never a private field or what was there already", () => {
  const page = `[1] searchbox Name (has: "Asha Verma") (in the row: Passenger 1 Select Gender (Male))\n[2] input Age (has: "24") (in the row: Passenger 1)\n[3] select Select Gender Male Female Transgender (chosen: "Female", options: Select Gender | Male | Female | Transgender)\n[4] searchbox Name (has: "Ravi Verma")\n[5] input Age (has: "58")\n[6] input Passenger mobile number * (has: "9000000001")\n[7] input Aadhaar number (private, filled in)`;
  const puts = [{ label: "Name", value: "Asha" }, { label: "Name", value: "Asha Verma" }, { label: "Age", value: "24" }, { label: "Select Gender Male Female Transgender", value: "Female" }, { label: "Name", value: "Ravi Verma" }, { label: "Age", value: "58" }];
  assert.equal(showPuts(page, puts), "Name: Asha Verma, Age: 24, Female, Name: Ravi Verma, Age: 58");
  assert.equal(showPuts("nothing here", puts), "");
});

test("a name that the page cut short is still shown", () => {
  assert.equal(showPuts(`[1] input Full name (has: "Asha Verma Kulka")`, [{ label: "Full name", value: "Asha Verma Kulkarni" }]), "Full name: Asha Verma Kulka");
  assert.equal(showPuts(`[1] input Full name (has: "Ash")`, [{ label: "Full name", value: "Asha Verma Kulkarni" }]), "", "too short to be sure");
});
