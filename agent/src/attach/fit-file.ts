import { readFile } from "node:fs/promises";
import { z } from "zod";
import { withParts } from "../parts.ts";
import { run } from "../sandbox.ts";
import { type Limits, type Measured, PICTURES, kindOf, misses } from "./limits.ts";

const script = await readFile(new URL("../../sandbox/fit.py", import.meta.url), "utf8");
const inQuotes = (code: string) => `'${code.replaceAll("'", "'\\''")}'`;
const FIT = `python3 -I -c ${inQuotes(script)}`;
const LOOK = `python3 -I -c ${inQuotes(`
import sys
from PIL import Image
image = Image.open(sys.argv[1])
turned = image.getexif().get(274, 1) >= 5
print(*(image.size[::-1] if turned else image.size))
image.thumbnail((300, 300))
light = sorted(image.convert("RGBA").convert("L").getdata())
at = lambda share: light[int(share * (len(light) - 1))]
print("paper" if at(0.15) > 0.6 * max(1, at(0.95)) else "scene")
`)}`;
const TO_PDF = `out=$(mktemp -d "\${TMPDIR:-/tmp}/office.XXXXXX") && soffice "-env:UserInstallation=file://\${TMPDIR:-/tmp}/office" --headless --convert-to pdf --outdir "$out" "$1" >/dev/null 2>&1 && mv "$out"/*.pdf "$2/paper.pdf"`;
/** Papers that are turned into a PDF first. */
const PAPERS = ["docx", "doc", "odt", "rtf", "txt", "xlsx", "xls", "pptx", "ppt"];
/** What a picture or a PDF is best turned into, the first one that the site takes. */
const BEST = ["jpg", "png", "webp", "pdf"];

/** What the file is, which decides what may be cut: a photo to its shape, a signature only around it, a paper never. */
export type About = "photo" | "signature" | "paper";
/** A file ready to go to a website. `notes` say what was changed. Nothing was if `isCopy` is false. */
export type Fitted = Measured & { data: Buffer; isCopy: boolean; notes: readonly string[] };
const about = z.object({ width: z.number().nullable(), height: z.number().nullable(), notes: z.array(z.string()), problem: z.string().nullable() });
type Options = { folder: string; /** Where it is in the work folder. */ path: string; data: Buffer; limits: Limits; about: About; signal?: AbortSignal };

export type Look = Pick<Measured, "width" | "height"> & { /** Nearly all of it is light, as with a signature or a page. A photo of a person is not. Null if it can't be told. */ isPaper: boolean | null };
/** Its size, and whether it is ink on paper. The agent can't see pictures, and from a phone they all have the same name. */
export async function lookAt(folder: string, path: string, signal?: AbortSignal): Promise<Look> {
  const { code, output } = await run(folder, `${LOOK} "$1"`, { args: [path], signal });
  const [size = "", look] = output.trim().split("\n");
  const [width, height] = size.split(" ").map(Number);
  return code === 0 && width > 0 && height > 0 ? { width, height, isPaper: look === "paper" } : { width: null, height: null, isPaper: null };
}

function targetFor(kind: string, { kinds }: Limits): string | null {
  if (kinds.length === 0 || kinds.includes(kind)) return BEST.includes(kind) ? kind : PICTURES.includes(kind) ? "jpg" : null;
  return BEST.find((one) => kinds.includes(one)) ?? null;
}

const cannot = (why: string) => new Error(`No copy of it fits this box: ${why}`);

/** The file itself if the site takes it as it is, or else a copy that keeps to every rule. Fails if there can't be one. */
export async function fitFile({ folder, path, data, limits, about: kindOfThing, signal }: Options): Promise<Fitted> {
  const kind = kindOf(path, data);
  const isPicture = PICTURES.includes(kind);
  const { width, height } = isPicture ? await lookAt(folder, path, signal) : { width: null, height: null };
  const own: Measured = { kind, bytes: data.length, width, height };
  if (!misses(own, limits)) return { ...own, data, isCopy: false, notes: [] };
  const isPaper = PAPERS.includes(kind);
  const to = isPicture || isPaper || kind === "pdf" ? targetFor(isPaper ? "pdf" : kind, limits) : null;
  if (!to) throw cannot(`it is a ${kind.toUpperCase()} file, and the site takes ${limits.kinds.join(", ").toUpperCase() || "something else"}`);
  const rules = JSON.stringify({ least: limits.least, most: limits.most, shape: to === "pdf" ? null : limits.shape, from: isPicture ? "picture" : "pdf", to, about: kindOfThing });
  const command = isPaper ? `${TO_PDF} && ${FIT} "$2/paper.pdf"` : `${FIT} "$1"`;
  return withParts(folder, `${command} "$2" ${inQuotes(rules)}`, path, async (_, read) => {
    const { problem, notes, ...size } = about.parse(JSON.parse((await read("about.json")).toString("utf8")));
    if (problem) throw cannot(problem);
    const copy = await read("fitted");
    return { kind: to, bytes: copy.length, ...size, data: copy, isCopy: true, notes: isPaper ? [`turned from ${kind.toUpperCase()} into ${to === "pdf" ? "a PDF" : "a picture"}`, ...notes] : notes };
  }, signal, isPaper);
}
