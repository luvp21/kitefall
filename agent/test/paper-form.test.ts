import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Scan } from "../src/document-ai.ts";
import { type PaperForm, fillForm, leftToUser, openForm, readAnswers, tellFilled, tellForm, wordsAt } from "../src/paper-form.ts";
import { canSandbox, run } from "../src/sandbox.ts";

const folder = await mkdtemp(join(tmpdir(), "kitefall-form-"));
const hasTools = await canSandbox(folder) && (await run(folder, 'python3 -c "import pypdf, reportlab, PIL, pdfplumber, pypdfium2, numpy" && pdftotext -v')).code === 0;
const skip = !hasTools && "the sandbox or the document tools are not here";
/** One form three times: typed, as a tilted photo with a shadow, and as a PDF with real fields. */
const MAKE = `
import numpy as np, pypdfium2
from PIL import Image, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
W, H = A4
c = canvas.Canvas("card.pdf", pagesize=A4)
def say(x, y, words): c.setFont("Helvetica", 10); c.drawString(x, H - y, words)
say(200, 60, "LIBRARY CARD"); say(50, 125, "Full name:"); c.line(125, H - 127, W - 50, H - 127)
say(50, 155, "Email: " + "." * 95)
say(50, 185, "Roll number:")
for i in range(6): c.rect(140 + i * 18, H - 189, 18, 16)
say(50, 215, "Student"); c.rect(100, H - 217, 10, 10)
for i, words in enumerate(["Phone number", "Aadhaar number"]): c.rect(50, H - 264 - i * 24, 150, 24); c.rect(200, H - 264 - i * 24, 300, 24); say(56, 256 + i * 24, words)
say(50, 330, "Why do you want it?"); c.rect(50, H - 410, W - 100, 70)
c.line(370, H - 480, W - 50, H - 480); say(400, 494, "Signature")
c.save()
page = pypdfium2.PdfDocument("card.pdf")[0].render(scale=2.6).to_pil().convert("RGB").rotate(2, expand=True, fillcolor=(214, 208, 198), resample=Image.BICUBIC).filter(ImageFilter.GaussianBlur(1))
dots = np.asarray(page).astype(float) * np.linspace(1, .75, page.width)[None, :, None]
Image.fromarray((dots + np.random.default_rng(1).normal(0, 5, dots.shape)).clip(0, 255).astype("uint8")).save("photo.jpg", quality=75)
c = canvas.Canvas("fields.pdf", pagesize=A4); f = c.acroForm
c.drawString(60, 740, "Name"); f.textfield(name="name", x=150, y=732, width=250, height=20)
c.drawString(60, 700, "Plan"); f.choice(name="plan", value="Monthly", options=["Monthly", "Yearly"], x=150, y=692, width=120, height=20)
c.drawString(60, 660, "Member"); f.checkbox(name="member", x=150, y=656, size=14); c.save()
`;
before(async () => { if (hasTools) { await writeFile(join(folder, "make.py"), MAKE); const made = await run(folder, "python3 make.py"); assert.equal(made.code, 0, made.output); } });
after(() => rm(folder, { recursive: true, force: true }));

const signal = new AbortController().signal;
const open = (path: string, read?: (scan: Scan) => Promise<string[]>) => openForm(folder, path, { signal, script: "en-IN", turn: 0, onSending: () => {}, read: read ?? (() => assert.fail("nothing should leave the laptop")) });
const numberOf = (form: PaperForm, question: string) => Number(form.text.split("\n").find((line) => line.includes(question))?.match(/\[(\d+)\]/)?.[1]);
const textOf = async (file: string) => (await run(folder, 'pdftotext -layout "$1" -', { args: [file] })).output;

test("a typed form gets a number in every empty place, without leaving the laptop", { skip }, async () => {
  const form = await open("card.pdf");
  assert.equal(form.sent, 0);
  assert.deepEqual(form.places.map(({ kind }) => kind), ["line", "line", "letters", "tick", "cell", "cell", "cell", "line"]);
  assert.match(form.text, /Full name: \[1\]\nEmail: \[2\]\nRoll number: \[3\]\nStudent \[4\]\nPhone number \[5\]\nAadhaar number \[6\]/);
  assert.match(tellForm(form), /\[3\] has 6/);
});

test("answers are written on a copy, and what only the user may write stays empty", { skip }, async () => {
  const form = await open("card.pdf");
  const at = (question: string) => numberOf(form, question);
  const first = await fillForm(folder, form, [
    { n: at("Full name"), question: "Full name", text: "Asha Rao" }, { n: at("Roll"), question: "Roll number", text: "21-1234567" }, { n: at("Student"), question: "Student", text: "yes" },
    { n: at("Aadhaar"), question: "Number", text: "1234 5678 9012" }, { n: 8, question: "Signature", text: "Asha Rao" }, { n: 99, question: "Nothing", text: "x" },
  ], signal);
  assert.deepEqual(first.refused.map(({ n }) => n), [6, 8, 99]);
  assert.match(first.problems[0].why, /only 6 boxes/);
  const second = await fillForm(folder, first.form, [{ n: at("Roll"), question: "Roll number", text: "211234" }, { n: 7, question: "Why", text: "To read more. ".repeat(12) }], signal);
  assert.equal(second.form.file, first.form.file);
  assert.deepEqual(second.problems, []);
  const text = await textOf(String(second.form.file));
  assert.match(text, /Asha Rao/);
  assert.match(text, /2\s*1\s*1\s*2\s*3\s*4/);
  assert.doesNotMatch(text, /5678/);
  assert.match(await readFile(join(folder, `${String(second.form.file).replace(/\.pdf$/, "")}.text.txt`), "utf8"), /Full name: Asha Rao\n[\s\S]*Student \[ticked\][\s\S]*Aadhaar number \(empty\)/);
  assert.match(tellFilled(first), /Left empty for the user[\s\S]*\[6\]/);
  // A file from an earlier job is never written over.
  const again = await fillForm(folder, form, [{ n: 1, question: "Full name", text: "Ravi" }], signal);
  assert.equal(again.form.file, "card, filled in 2.pdf");
  assert.match(await textOf("card.pdf"), /LIBRARY CARD/);
  assert.equal((await readdir(folder)).some((name) => name.startsWith(".kitefall-")), false);
});

test("a tilted photo with a shadow has the same empty places, and Sarvam only gets the numbered page", { skip }, async () => {
  const scans: Scan[] = [];
  const form = await open("photo.jpg", async (scan) => { scans.push(scan); return ["Full name: [1]\nEmail: [2]\nRoll number:\nStudent [4]"]; });
  assert.deepEqual(form.places.map(({ kind }) => kind), ["line", "line", "letters", "tick", "cell", "cell", "cell", "line"]);
  assert.deepEqual([scans.length, scans[0].type, form.sent], [1, "application/pdf", 1]);
  // A number that Sarvam skipped is described by where it is.
  assert.match(tellForm(form), /got lost[^\n]*\[3\] is a row of letter boxes, below \[2\] and above \[4\]/);
  const { form: done } = await fillForm(folder, form, [{ n: 1, question: "Full name", text: "Asha Rao" }], signal);
  assert.match(await textOf(String(done.file)), /Asha Rao/);
});

test("answers in Indian scripts are written with joined letters", { skip }, async (t) => {
  if (!/\S/.test((await run(folder, "fc-list :lang=hi file")).output)) { t.skip("there is no Hindi font here"); return; }
  const { form, problems } = await fillForm(folder, await open("card.pdf"), [{ n: 1, question: "Full name", text: "आशा राव" }, { n: 7, question: "Why", text: "मुझे विज्ञान की किताबें पढ़ना अच्छा लगता है। ".repeat(4) }], signal);
  assert.deepEqual([problems, form.answers.length], [[], 2]);
  // They are drawn as small pictures, as the PDF tools here can't join these letters.
  assert.match((await run(folder, 'pdfimages -list "$1"', { args: [String(form.file)] })).output, /image/);
});

test("a PDF with real fields is filled through its fields", { skip }, async () => {
  const form = await open("fields.pdf");
  assert.match(tellForm(form), /\[2\] Monthly \/ Yearly/);
  const { form: done, problems } = await fillForm(folder, form, [{ n: 1, question: "Name", text: "Asha Rao" }, { n: 2, question: "Plan", text: "Weekly" }, { n: 3, question: "Member", text: "yes" }], signal);
  assert.match(problems[0].why, /Monthly, Yearly/);
  const values = await run(folder, `python3 -c 'import sys; from pypdf import PdfReader; f = PdfReader(sys.argv[1]).get_fields(); print(f["name"]["/V"], f["member"]["/V"])' "$1"`, { args: [String(done.file)] });
  assert.match(values.output, /Asha Rao \/Yes/);
});

test("the words next to a place say what belongs there", () => {
  const text = "Course: [1] Year: [2]\nReason: [3] Lost [4] Damaged\nAadhaar number | [5]";
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => wordsAt(text, n)), ["Course", "Year", "Reason", "Lost", "Aadhaar number"]);
  assert.match(String(leftToUser({ kind: "cell" }, "Number", "Aadhaar number")), /ID/);
  assert.match(String(leftToUser({ kind: "line" }, "हस्ताक्षर", "")), /sign/);
  assert.match(String(leftToUser({ kind: "tick" }, "I agree to the terms", "")), /promise/);
  assert.equal(leftToUser({ kind: "line" }, "Full name", "Full name"), null);
});

test("answers that come as numbers or true are understood, and nonsense isn't", () => {
  assert.deepEqual(readAnswers([{ place: "3", question: "Year", answer: 2 }, { place: 4, answer: true }]), [{ n: 3, question: "Year", text: "2" }, { n: 4, question: "", text: "yes" }]);
  assert.equal(readAnswers("Asha"), null);
});
