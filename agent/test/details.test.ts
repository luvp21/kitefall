import assert from "node:assert/strict";
import { test } from "node:test";
import { carriesDetails, leftOut } from "../src/details.ts";

const saved = [{ label: "Full name", value: "Asha Verma" }, { label: "Email", value: "asha@example.com" }, { label: "College", value: "Riverside College" }, { label: "Mumma’s number", value: "+910000000000" }];

test("an empty field is only pointed out when the user saved what goes in it", () => {
  assert.deepEqual(leftOut(["Customer name:", "E-mail address:", "Delivery instructions:"], saved).map(({ field, value }) => [field, value]), [["Customer name:", "Asha Verma"], ["E-mail address:", "asha@example.com"]]);
  assert.deepEqual(leftOut(["Father's name", "User name", "Company name", "Middle name", "Mobile number", "Which college did your brother go to"], saved), []);
  assert.deepEqual(leftOut(["Name"], []), []);
});

test("a website they named without https is opened like any other, and goes nowhere else", () => {
  const list = [{ label: "College portal", value: "portal2.riverside-college.example" }];
  assert.equal(carriesDetails("https://portal2.riverside-college.example/login", list), false);
  assert.equal(carriesDetails("http://www.portal2.riverside-college.example", list), false);
  assert.equal(carriesDetails("https://elsewhere.example/?from=portal2.riverside-college.example", list), true);
  assert.equal(carriesDetails("https://elsewhere.example/?m=asha.verma@mail.example", [{ label: "Email", value: "asha.verma@mail.example" }]), true);
});
