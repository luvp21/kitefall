import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOf, misses, readLimits } from "../../src/attach/limits.ts";

const sizes = (says: string) => { const { least, most } = readLimits(says, ""); return [least, most]; };
const shape = (says: string) => readLimits(says, "").shape;

test("reads the sizes a website allows, however it writes them", () => {
  assert.deepEqual(sizes("JPG, 20 KB to 50 KB"), [20_480, 50_000]);
  assert.deepEqual(sizes("Size should be between 20 and 50 kb"), [20_480, 50_000]);
  assert.deepEqual(sizes("20-50KB"), [20_480, 50_000]);
  assert.deepEqual(sizes("Max. file size: 2 MB"), [null, 2_000_000]);
  assert.deepEqual(sizes("(not more than 100KB)"), [null, 100_000]);
  assert.deepEqual(sizes("less than 1.5 MB"), [null, 1_500_000]);
  assert.deepEqual(sizes("at least 10 KB and up to 200 KB"), [10_240, 200_000]);
  assert.deepEqual(sizes("Minimum size 10 KB, maximum size 1 MB"), [10_240, 1_000_000]);
  assert.deepEqual(sizes("not less than 5 KB"), [5120, null]);
  assert.deepEqual(sizes("File size 50 KB"), [null, 50_000]);
  assert.deepEqual(sizes("Upload your latest photo"), [null, null]);
});

test("reads the shape in pixels or on paper, and whether it is a must or a limit", () => {
  assert.deepEqual(shape("200 x 230 pixels"), { width: 200, height: 230, rule: "exact" });
  assert.deepEqual(shape("Dimensions 140×60 px (preferred)"), { width: 140, height: 60, rule: "exact" });
  assert.deepEqual(shape("Width 200px, Height: 230px"), { width: 200, height: 230, rule: "exact" });
  assert.deepEqual(shape("230 x 200 px (H x W)"), { width: 200, height: 230, rule: "exact" });
  assert.deepEqual(shape("minimum 600 x 600 px"), { width: 600, height: 600, rule: "least" });
  assert.deepEqual(shape("up to 1024x1024 pixels"), { width: 1024, height: 1024, rule: "most" });
  assert.deepEqual(shape("3.5 cm x 4.5 cm"), { width: 35, height: 45, rule: "ratio" });
  assert.deepEqual(shape("3.5cm × 4.5cm at 200 dpi"), { width: 276, height: 354, rule: "exact" });
  assert.equal(shape("Page 1 of 3, call 0 22 1234"), null);
});

test("takes the types from the box, and narrows them by what is written there", () => {
  assert.deepEqual(readLimits("", ".jpg,.jpeg").kinds, ["jpg"]);
  assert.deepEqual(readLimits("", "image/*,application/pdf").kinds, ["jpg", "png", "webp", "gif", "pdf"]);
  assert.deepEqual(readLimits("JPG only", "image/*").kinds, ["jpg"]);
  assert.deepEqual(readLimits("PDF or DOCX", "").kinds, ["pdf", "docx"]);
  assert.deepEqual(readLimits("Your best work", "").kinds, []);
});

test("knows a file by what is in it, not by its name", () => {
  assert.equal(kindOf("me.jpg", Buffer.from([0x89, 0x50, 0x4e, 0x47])), "png");
  assert.equal(kindOf("me.JPEG", Buffer.from([0xff, 0xd8, 0xff])), "jpg");
  assert.equal(kindOf("cv.pdf", Buffer.from("%PDF-1.7")), "pdf");
  assert.equal(kindOf("cv.docx", Buffer.from("PK\u0003\u0004")), "docx");
});

test("says what a file misses, and leaves one alone that fits", () => {
  const limits = readLimits("JPG, 20 KB to 50 KB, 200 x 230 px", "");
  assert.equal(misses({ kind: "jpg", bytes: 40_000, width: 200, height: 230 }, limits), false);
  assert.equal(misses({ kind: "jpg", bytes: 60_000, width: 200, height: 230 }, limits), true);
  assert.equal(misses({ kind: "jpg", bytes: 10_000, width: 200, height: 230 }, limits), true);
  assert.equal(misses({ kind: "png", bytes: 40_000, width: 200, height: 230 }, limits), true);
  assert.equal(misses({ kind: "jpg", bytes: 40_000, width: 400, height: 460 }, limits), true);
  assert.equal(misses({ kind: "pdf", bytes: 90_000, width: null, height: null }, readLimits("", "")), false);
});
