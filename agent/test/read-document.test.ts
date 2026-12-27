import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Scan } from "../src/document-ai.ts";
import { readDocument } from "../src/read-document.ts";
import { canSandbox, run } from "../src/sandbox.ts";

let folder = "";
folder = await mkdtemp(join(tmpdir(), "kitefall-read-"));
const hasTools = await canSandbox(folder) && (await run(folder, 'python3 -c "import pypdf, reportlab, PIL" && pdftotext -v')).code === 0;
const skip = !hasTools && "the sandbox or the document tools are not here";
/** A PDF with typed pages (T) and pages that are only a picture (P), and a photo that knows where it was taken. */
const MAKE = `
import sys
from PIL import Image
from reportlab.pdfgen import canvas
Image.new("RGB", (60, 40), "gray").save("dot.png")
def make(name, pages):
    pdf = canvas.Canvas(name)
    for number, kind in enumerate(pages, 1):
        if kind == "T": pdf.drawString(60, 700, "This is page %d and it was typed on a computer, so it has text." % number)
        if kind == "P": pdf.drawImage("dot.png", 50, 50, 400, 600)
        pdf.showPage()
    pdf.save()
make("mixed.pdf", "TPTPB"); make("long.pdf", "P" * 45); make("huge.pdf", "T" * 63)
from PIL import ImageDraw
page = Image.new("RGB", (900, 1200), "white"); draw = ImageDraw.Draw(page)
words = "The tax for this house is due by the end of August and can be paid at the city office or on its website".split()
for line in range(26): draw.text((70, 60 + line * 40), " ".join(words[(line * 5 + at) % len(words)] for at in range(11)), fill="black", font_size=22)
page.save("upright.jpg"); page.rotate(90, expand=True).save("side.jpg"); page.rotate(-4, expand=True, fillcolor="gray").save("slanted.jpg")
photo = Image.new("RGB", (80, 40), "white"); exif = photo.getexif(); exif[0x0112] = 6; exif[0x010F] = "SecretPhone"; photo.save("photo.jpg", exif=exif)
`;
before(async () => { if (hasTools) { await writeFile(join(folder, "make.py"), MAKE); assert.equal((await run(folder, "python3 make.py")).code, 0); } });
after(() => rm(folder, { recursive: true, force: true }));

function start(path: string, more: Partial<Parameters<typeof readDocument>[2]> = {}) {
  const scans: Scan[] = [];
  const sending: number[] = [];
  const read = async (scan: Scan) => { scans.push(scan); return Array.from({ length: 20 }, (_, index) => `seen ${index + 1}`); };
  return { scans, sending, result: readDocument(folder, path, { signal: new AbortController().signal, script: "en-IN", writing: "printed", isEveryPage: false, onSending: (pages) => sending.push(pages), read, ...more }) };
}

test("only the pages that are pictures leave the laptop", { skip }, async () => {
  const { scans, sending, result } = start("mixed.pdf");
  const { text, sent, file } = await result;
  assert.deepEqual([sent, sending, scans.length], [2, [2], 1]);
  assert.match(text, /## Page 1\nThis is page 1[^#]*## Page 2\nseen 1\n\n## Page 3\nThis is page 3[^#]*## Page 4\nseen 2\n\n## Page 5/);
  assert.equal(await readFile(join(folder, file), "utf8"), text);
  assert.doesNotMatch(scans[0].data.toString("latin1"), /typed on a computer/);
});

test("a form filled in by hand is looked at on every page", { skip }, async () => {
  assert.deepEqual((await start("mixed.pdf", { writing: "mixed" }).result).sent, 5);
});

test("long documents go in parts, and what was left out is said", { skip }, async () => {
  const long = start("long.pdf");
  const { text, sent } = await long.result;
  assert.deepEqual([sent, long.scans.length], [45, 3]);
  assert.match(text, /## Page 21\nseen 1\n/);
  const huge = start("huge.pdf");
  assert.match((await huge.result).text, /Only the first 60 pages were read, and 3 more are left/);
  assert.deepEqual(huge.sending, []);
});

test("a photo is turned upright and doesn't say where or with what it was taken", { skip }, async () => {
  const { scans, result } = start("photo.jpg");
  assert.equal((await result).file, "photo.text.txt");
  assert.doesNotMatch(scans[0].data.toString("latin1"), /SecretPhone|Exif/);
  assert.deepEqual((await readdir(folder)).filter((name) => name.startsWith(".kitefall")), [], "nothing is left behind");
});

/** Width and height, from the picture's own header. */
function sizeOf(jpeg: Buffer) {
  let at = 2;
  while (jpeg[at + 1] < 0xc0 || jpeg[at + 1] > 0xc2) at += 2 + jpeg.readUInt16BE(at + 2);
  return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)];
}

test("a paper photographed on its side is turned before it is read, and any other is left as it is", { skip }, async () => {
  const shapeOf = async (name: string) => { const { scans, result } = start(name); await result; const [wide, high] = sizeOf(scans[0].data); return high > wide ? "standing" : "lying"; };
  assert.deepEqual(await Promise.all(["side.jpg", "upright.jpg", "slanted.jpg"].map(shapeOf)), ["standing", "standing", "standing"]);
});

test("nothing outside the work folder can be read", { skip }, async () => {
  await assert.rejects(start("../../etc/secret.pdf").result, /Only files in the work folder/);
  await assert.rejects(start("notes.docx").result, /markitdown/);
});
