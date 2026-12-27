import { z } from "zod";
import { PAGES_PER_JOB, type Scan, UNREAD, type Writing, readScan } from "./document-ai.ts";
import { withParts } from "./parts.ts";
import { inPlainPlaces, writeFile } from "./sandbox.ts";

/** Half a rupee a page, so 60 pages cost ₹30. */
export const MAX_PAGES = 60;
const MAX_RETURNED = 240_000;
/**
 * Phone photos say where they were taken. Drawing the picture again leaves that out, and turns it the right way up. A phone held flat
 * over a paper often gets that wrong. Text on its side can hardly be read, so if its lines run from top to bottom, it is turned once
 * more. It may be upside down then, which reads just as well.
 */
const PHOTO = `python3 -c '
import sys
import numpy as np
from PIL import Image, ImageChops, ImageFilter, ImageOps
def is_on_its_side(picture):
    small = picture.convert("L")
    small.thumbnail((1000, 1000))
    ink = ImageChops.subtract(small.filter(ImageFilter.GaussianBlur(9)), small, 1, -8).point(lambda dark: min(dark, 60))
    along = across = 0
    # A photo is never quite straight, so a few slants are tried. Lines of text make rows of ink with gaps between them.
    for slant in range(-9, 10, 3):
        marks = np.asarray(ink.rotate(slant, Image.Resampling.BILINEAR), float)
        rows = columns = 0
        for top in range(0, marks.shape[0] - 99, 100):
            for left in range(0, marks.shape[1] - 99, 100):
                tile = marks[top:top + 100, left:left + 100]
                if tile.mean() < 0.6: continue
                rows += (np.diff(tile.mean(1)) ** 2).sum() / tile.mean()
                columns += (np.diff(tile.mean(0)) ** 2).sum() / tile.mean()
        along, across = max(along, rows), max(across, columns)
    return along < 0.75 * across
picture = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB")
picture.thumbnail((3000, 3000))
if is_on_its_side(picture): picture = picture.transpose(Image.Transpose.ROTATE_90)
picture.save(sys.argv[2] + "/photo.jpg", quality=90)
' "$1" "$2"`;
/** Reads what a PDF already says about itself, and puts only the pages that are pictures into new files. */
const splitPdf = (isEveryPage: boolean) => `python3 -c '
import json, subprocess, sys
from pypdf import PdfReader, PdfWriter
source, out = sys.argv[1], sys.argv[2]
pages = PdfReader(source).pages
said = subprocess.run(["pdftotext", "-layout", "-l", "${MAX_PAGES}", source, "-"], capture_output=True).stdout.decode("utf8", "replace").split("\\f")
PICTURE = {b"Do", b"INLINE IMAGE"}
SHAPES = {b"f", b"f*", b"F", b"B", b"B*", b"b", b"b*", b"S", b"s", b"sh"}
def is_picture(index, page):
    letters = len("".join(said[index].split())) if index < len(said) else 0
    if letters >= 40: return False
    contents = page.get_contents()
    drawn = {step for _, step in contents.operations} if contents is not None else set()
    # With a few typed letters, only a picture is worth a look. Without any, so are letters drawn as shapes. An empty page never is.
    return bool(drawn & (PICTURE if letters else PICTURE | SHAPES))
count = min(len(pages), ${MAX_PAGES})
sent = [index for index in range(count) if ${isEveryPage ? "True" : "is_picture(index, pages[index])"}]
for start in range(0, len(sent), ${PAGES_PER_JOB}):
    writer = PdfWriter()
    for index in sent[start:start + ${PAGES_PER_JOB}]: writer.add_page(pages[index])
    writer.write(out + "/scan-%03d.pdf" % start)
json.dump({"all": len(pages), "sent": sent, "said": [text.strip() for text in (said + [""] * count)[:count]]}, open(out + "/pages.json", "w"))
' "$1" "$2"`;
const split = z.object({ all: z.number(), sent: z.array(z.number()), said: z.array(z.string()) });

type Options = { signal: AbortSignal; script: string; writing: Writing; /** Looks at the pages themselves, also where the file has text of its own. */ isEveryPage: boolean; /** Told before anything leaves the laptop. */ onSending: (pages: number) => void; read?: (scan: Scan, signal: AbortSignal) => Promise<string[]> };
export type Reading = { file: string; text: string; /** How many pages Sarvam looked at. The rest had text already. */ sent: number };

const typeOf = (path: string) => path.split(".").at(-1)?.toLowerCase() ?? "";
const PICTURES = ["jpg", "jpeg", "png", "webp", "bmp", "gif"];

async function readPdf(folder: string, path: string, { signal, script, writing, isEveryPage, onSending, read = readScan }: Options) {
  // What is written on a printed form by hand is never in the file's own text.
  return withParts(folder, splitPdf(isEveryPage || writing !== "printed"), path, async (names, open) => {
    const { all, sent, said } = split.parse(JSON.parse((await open("pages.json")).toString("utf8")));
    if (sent.length > 0) onSending(sent.length);
    const scans = names.filter((name) => name.startsWith("scan-"));
    const seen = (await Promise.all(scans.map(async (name, index) => {
      const pages = await read({ data: await open(name), type: "application/pdf", script, writing }, signal);
      const asked = Math.min(PAGES_PER_JOB, sent.length - index * PAGES_PER_JOB);
      return Array.from({ length: asked }, (_, place) => pages[place] ?? UNREAD);
    }))).flat();
    const pages = said.map((text, index) => (sent.includes(index) ? seen[sent.indexOf(index)] : text));
    return { pages, sent: sent.length, left: all - pages.length };
  }, signal);
}

async function readPicture(folder: string, path: string, { signal, script, writing, onSending, read = readScan }: Options) {
  const isTiff = /^tiff?$/.test(typeOf(path));
  return withParts(folder, isTiff ? 'cp "$1" "$2/photo.tiff"' : PHOTO, path, async ([name], open) => {
    onSending(1);
    const pages = await read({ data: await open(name), type: isTiff ? "image/tiff" : "image/jpeg", script, writing }, signal);
    return { pages: pages.length > 0 ? pages : [UNREAD], sent: Math.max(1, pages.length), left: 0 };
  }, signal);
}

/** Reads a PDF, a scan or a photo from the work folder. Pages that already have text stay on the laptop. */
export async function readDocument(folder: string, path: string, options: Options): Promise<Reading> {
  const type = typeOf(path);
  if (type !== "pdf" && type !== "tif" && type !== "tiff" && !PICTURES.includes(type)) throw new Error("Only PDFs, photos and scans can be read this way. For an Office file, run: markitdown FILE");
  const { pages, sent, left } = await (type === "pdf" ? readPdf : readPicture)(folder, path, options);
  const text = [
    ...(pages.length === 1 ? pages : pages.map((page, index) => `## Page ${index + 1}\n${page}`)),
    ...(left > 0 ? [`(Only the first ${pages.length} pages were read, and ${left} more are left. Tell the user.)`] : []),
  ].join("\n\n");
  const file = `${inPlainPlaces(folder, path).replace(/^\/work\//, "").replace(/\.[^./]+$/, "")}.text.txt`;
  if ((await writeFile(folder, file, text, options.signal)).code !== 0) throw new Error("The text could not be saved");
  return { file, sent, text: text.length > MAX_RETURNED ? `${text.slice(0, MAX_RETURNED)}\n(The rest is in ${file}.)` : text };
}
