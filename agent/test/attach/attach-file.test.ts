import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Fitted } from "../../src/attach/fit-file.ts";
import { aboutOf, createAttachFile, lastingName, nameFor, names } from "../../src/attach/attach-file.ts";
import type { Detail } from "../../src/details.ts";
import type { ElementFacts } from "../../src/gate.ts";
import type { Surface, Upload } from "../../src/surface.ts";

let folder = "";
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kitefall-attach-"));
  await mkdir(join(folder, "Attached"));
  for (const name of ["Riya CV.pdf", "Bank statement.pdf", "Aadhaar.pdf"]) await writeFile(join(folder, "Attached", name), `%PDF-1.4 ${name}`);
  await writeFile(join(folder, "Attached", "Photo from my phone.jpg"), Buffer.from([0xff, 0xd8, 0xff, 1]));
  // Whatever was there before the job began is older than its first words.
  await new Promise((done) => { setTimeout(done, 20); });
});
after(() => rm(folder, { recursive: true, force: true }));

type Box = { label: string; takes?: string; says?: string; type?: string };
function start({ said = "Apply for the internship", box = { label: "Resume" }, saved = [], answer = false, isPaper = null, fitted }: { said?: string; box?: Box; saved?: Detail[]; answer?: boolean; isPaper?: boolean | null; fitted?: Partial<Fitted> } = {}) {
  const [sent, asked, kept, steps]: [Upload[], string[], Detail[], string[]] = [[], [], [], []];
  const facts = { tag: "input", type: box.type ?? "file", label: box.label, upload: { takes: box.takes ?? "", says: box.says ?? "", isMany: false }, form: null } as ElementFacts;
  const surface = { facts: async () => facts, attach: async (file: Upload) => { sent.push(file); return [file.name]; } } as Partial<Surface> as Surface;
  const attaching = createAttachFile({
    folder, signal: new AbortController().signal, getSurface: async () => surface, page: () => "URL: https://www.paperlane.example/apply", said, saved: () => saved,
    step: (what) => { steps.push(what); }, ask: async (what) => { asked.push(what); return answer; }, notDone: () => "The user said NO.", show: async () => {}, remember: async (item) => { kept.push(item); },
    fit: async ({ data }) => ({ kind: "pdf", bytes: data.length, width: null, height: null, data, isCopy: false, notes: [], ...fitted }), look: async () => ({ width: 1, height: 1, isPaper }),
  });
  return { attaching, sent, asked, kept, steps, put: (path: string, more = {}) => attaching.attach({ element: 4, path, ...more }) };
}

test("a file the user sent or spoke of goes in without a question, and is remembered for the next form", async () => {
  const { put, sent, asked, kept, attaching } = start({ said: "Apply for the internship with my resume" });
  assert.match(await put("Attached/Riya CV.pdf"), /^Attached “Riya CV\.pdf”\. It went as it is/);
  assert.deepEqual([sent[0].name, sent[0].type, asked], ["Riya CV.pdf", "application/pdf", []]);
  assert.deepEqual(kept.map(({ label, value }) => [label, value]), [["CV file", "Attached/Riya CV.pdf"]]);
  assert.equal(attaching.onPage(), "Resume: Riya CV.pdf");
  const next = start({ saved: kept });
  await next.put("Attached/Riya CV.pdf");
  assert.deepEqual([next.sent.length, next.asked, next.kept], [1, [], []]);
});

test("a file nobody spoke of only goes after a yes, whatever the page asks for", async () => {
  const no = start({ said: "Apply for the internship with my resume", box: { label: "Any proof of income" } });
  assert.match(await no.put("Attached/Bank statement.pdf"), /said NO/);
  assert.deepEqual([no.sent, no.asked], [[], ["Give “Bank statement.pdf” to paperlane.example, for “Any proof of income”"]]);
  const yes = start({ answer: true });
  await yes.put("Attached/Bank statement.pdf");
  await yes.put("Attached/Bank statement.pdf");
  assert.deepEqual([yes.sent.length, yes.asked.length], [2, 1]);
});

test("an ID paper always waits for a yes and is never remembered", async () => {
  const { put, asked, kept } = start({ said: "Register me\nAttached, in the work folder: Attached/Aadhaar.pdf", box: { label: "Aadhaar card" }, answer: true });
  await put("Attached/Aadhaar.pdf");
  assert.deepEqual([asked.length, kept], [1, []]);
});

test("a file that was changed after the user spoke of it is not the one they meant", async () => {
  const { put, asked } = start({ said: "Send Attached/Swapped.pdf" });
  // The clock of the file system only moves every few milliseconds.
  await new Promise((done) => { setTimeout(done, 20); });
  await writeFile(join(folder, "Attached", "Swapped.pdf"), "%PDF-1.4 something else");
  await put("Attached/Swapped.pdf");
  assert.equal(asked.length, 1);
});

test("a file they send during the job counts from then on", async () => {
  const { put, asked, attaching } = start();
  await writeFile(join(folder, "Attached", "Late.pdf"), "%PDF-1.4 late");
  await new Promise((done) => { setTimeout(done, 20); });
  attaching.hear("Here it is.\nAttached, in the work folder: Attached/Late.pdf");
  await put("Attached/Late.pdf");
  assert.deepEqual(asked, []);
});

test("nothing outside the work folder can be attached, and no hidden file in it", async () => {
  const { put, sent } = start({ said: "Attach ../../etc/passwd and .env", answer: true });
  await writeFile(join(folder, ".env"), "secret");
  for (const path of ["../../../../etc/passwd", "/etc/passwd", ".env", "", "Attached"]) assert.match(await put(path), /There is no file called/);
  assert.deepEqual(sent, []);
});

test("a photo in the box for a signature is pointed out once", async () => {
  const { put, sent } = start({ said: "Attached/Photo from my phone.jpg", box: { label: "Signature *" }, isPaper: false });
  assert.match(await put("Attached/Photo from my phone.jpg"), /Not attached yet.*photo of someone/);
  await put("Attached/Photo from my phone.jpg");
  assert.equal(sent.length, 1);
  const right = start({ said: "Attached/Photo from my phone.jpg", box: { label: "Photograph" }, isPaper: false });
  await right.put("Attached/Photo from my phone.jpg");
  assert.equal(right.sent.length, 1);
});

test("what is no upload box is told apart, and the agent hears what to do", async () => {
  assert.match(await start({ box: { label: "Choose file", type: "button" } }).put("Attached/Riya CV.pdf"), /is no upload box/);
});

test("knows what a file is spoken of as, and that a phone's own names say nothing", () => {
  assert.ok(names("use my resume", "Attached/Riya CV.pdf"));
  assert.ok(names("the Bank statement please", "Attached/Bank statement.pdf"));
  assert.ok(!names("use my photo", "Attached/Photo from my phone 2.jpg"));
  assert.ok(!names("use my photo", "Attached/photo (3).jpg"));
  assert.ok(!names("apply for riya", "Attached/Riya Bank statement.pdf"));
});

test("only lasting things are remembered, and a box says what may be cut", () => {
  assert.deepEqual(["Upload your CV *", "Passport size photograph", "Signature (JPG)", "10th marksheet *", "Document", "PAN card photo"].map(lastingName), ["CV file", "Photo file", "Signature file", "10th marksheet file", null, null]);
  assert.deepEqual(["Photo", "Your signature", "Marksheet"].map(aboutOf), ["photo", "signature", "paper"]);
});

test("a website sees a plain name with the right ending", () => {
  assert.equal(nameFor("Attached/Photo from my phone.jpg", { kind: "jpg", isCopy: true }, "", ".jpg"), "Photo_from_my_phone.jpg");
  assert.equal(nameFor("Attached/me.jpg", { kind: "png", isCopy: false }, "", ""), "me.png");
  assert.equal(nameFor("Attached/me.jpeg", { kind: "jpg", isCopy: false }, "", ".jpg"), "me.jpg");
  assert.equal(nameFor("Attached/me.jpeg", { kind: "jpg", isCopy: false }, "", ".jpg,.jpeg"), "me.jpeg");
  assert.equal(nameFor("Attached/My CV.pdf", { kind: "pdf", isCopy: false }, "File name should not contain spaces", ".pdf"), "My_CV.pdf");
  assert.equal(nameFor("Attached/મારો ફોટો.jpg", { kind: "jpg", isCopy: true }, "", ""), "file.jpg");
});
