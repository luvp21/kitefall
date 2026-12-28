import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type About, fitFile } from "../../src/attach/fit-file.ts";
import { misses, readLimits } from "../../src/attach/limits.ts";
import { canSandbox, run } from "../../src/sandbox.ts";

const canJail = await canSandbox(tmpdir());
const skip = !canJail && "the sandbox is not allowed here";
let folder = "";
/** Made-up files: a portrait with a red dot where the head is, a signature on a large sheet, a scan, and a CV of two pages. */
const MAKE = `
import numpy, random
from PIL import Image, ImageDraw
import docx
noise = numpy.random.default_rng(1).integers(0, 60, (1600, 1200, 3), dtype="uint8")
face = Image.fromarray(noise + 90); ImageDraw.Draw(face).ellipse((450, 200, 750, 500), fill=(230, 20, 20)); face.save("me.jpg", quality=95)
shadow = numpy.linspace(240, 170, 2000)[None, :, None] + noise[:1500, :1, :1] * 0.1; sheet = Image.fromarray(numpy.broadcast_to(shadow, (1500, 2000, 3)).astype("uint8")); ImageDraw.Draw(sheet).line([(700, 800), (900, 650), (1000, 850), (1300, 700)], fill=(10, 10, 60), width=12); sheet.save("sign.png")
letter = docx.Document(); letter.add_paragraph("Riya Kapoor, second year"); letter.save("letter.docx")
`;
const PAPER = `
from PIL import Image, ImageDraw
pages = []
for number in (1, 2):
    page = Image.effect_noise((1240, 1754), 60).convert("RGB"); ImageDraw.Draw(page).text((100, 100), f"Page {number}", fill="black"); pages.append(page)
pages[0].save("cv.pdf", save_all=True, append_images=pages[1:], quality=95, resolution=150)
`;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kitefall-fit-"));
  if (!canJail) return;
  for (const code of [MAKE, PAPER]) { const { code: failed, output } = await run(folder, "python3 -", { input: code }); assert.equal(failed, 0, output); }
});
after(() => rm(folder, { recursive: true, force: true }));

const fit = async (name: string, says: string, takes = "", about: About = "paper") => {
  const limits = readLimits(says, takes);
  const fitted = await fitFile({ folder, path: name, data: await readFile(join(folder, name)), limits, about });
  assert.equal(misses(fitted, limits), false, `${fitted.bytes} bytes, ${fitted.width} x ${fitted.height}`);
  return fitted;
};
/** The colour of one pixel of a fitted picture, to see what was kept. */
async function colourAt(data: Buffer, x: number, y: number): Promise<number[]> {
  const { output } = await run(folder, `python3 -c 'import sys, io; from PIL import Image; print(*Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB").getpixel((int(sys.argv[1]), int(sys.argv[2]))))' "$1" "$2"`, { input: data, args: [String(x), String(y)] });
  return output.trim().split(" ").map(Number);
}

test("a photo gets the exact size a portal asks for, with the head still on it", { skip }, async () => {
  const { width, height, bytes, isCopy, notes, data } = await fit("me.jpg", "JPG, 20 KB to 50 KB, 200 x 230 px", ".jpg,.jpeg", "photo");
  assert.deepEqual([width, height, isCopy], [200, 230, true]);
  assert.ok(bytes > 20_480 && bytes <= 50_000);
  assert.match(notes.join(), /cut to the shape/);
  const [red, green] = await colourAt(data, 100, 45);
  assert.ok(red > 180 && green < 90, `${red} ${green}`);
});

test("a signature is freed from its empty sheet, and none of it is cut", { skip }, async () => {
  const { width, height, data } = await fit("sign.png", "JPG/JPEG, 10-20 KB, 140 x 60 pixels", "image/jpeg", "signature");
  assert.deepEqual([width, height], [140, 60]);
  const { output } = await run(folder, `python3 -c 'import sys, io; from PIL import Image; im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("L"); print(im.point(lambda l: 255 if l < 128 else 0).getbbox())'`, { input: data });
  const [left, top, right, bottom] = output.match(/\d+/g)!.map(Number);
  assert.ok(right - left > 90 && left > 0 && right < 140 && top > 0 && bottom < 60, output);
  // The sheet lay in a shadow, and none of that is left.
  for (const [x, y] of [[2, 2], [137, 2], [2, 57], [137, 57]]) assert.ok((await colourAt(data, x, y)).every((part) => part > 240), `${x} ${y}`);
});

test("a file that fits goes as it is, down to the last byte", { skip }, async () => {
  const { isCopy, data } = await fit("me.jpg", "Up to 5 MB", "image/*");
  assert.equal(isCopy, false);
  assert.ok(data.equals(await readFile(join(folder, "me.jpg"))));
});

test("a scan that is too large gets smaller, and stays a PDF with all its pages", { skip }, async () => {
  const { kind, data } = await fit("cv.pdf", "PDF, max 500 KB", ".pdf");
  assert.equal(kind, "pdf");
  const { output } = await run(folder, `python3 -c 'import sys, io, pypdf; print(len(pypdf.PdfReader(io.BytesIO(sys.stdin.buffer.read())).pages))'`, { input: data });
  assert.equal(output.trim(), "2");
});

test("a photo becomes a PDF, and a PDF a picture, if the site takes nothing else", { skip }, async () => {
  assert.equal((await fit("me.jpg", "", "application/pdf")).kind, "pdf");
  const { kind, notes } = await fit("cv.pdf", "max 300 KB", "image/png,image/jpeg");
  assert.deepEqual([kind, notes.length], ["jpg", 1]);
  assert.match(notes[0], /first of its 2 pages/);
});

test("a Word file becomes a PDF for a site that takes only those", { skip }, async () => {
  const { kind, notes } = await fit("letter.docx", "PDF up to 2 MB", ".pdf");
  assert.deepEqual([kind, notes], ["pdf", ["turned from DOCX into a PDF"]]);
  assert.equal((await fit("letter.docx", "PDF or DOCX", ".pdf,.docx")).isCopy, false);
});

test("says so when no copy can fit", { skip }, async () => {
  await assert.rejects(fit("cv.pdf", "", ".docx"), /PDF file, and the site takes DOCX/);
  await assert.rejects(fit("me.jpg", "3000 x 3000 px, max 10 KB", "image/jpeg", "photo"), /lowest quality/);
});
