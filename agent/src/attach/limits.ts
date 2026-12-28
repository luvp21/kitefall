/** `exact` has to be met to the pixel, `ratio` is only a shape, such as 3.5 by 4.5 cm. */
export type Shape = { width: number; height: number; rule: "exact" | "least" | "most" | "ratio" };
/** What a website takes in one upload box. No kinds means that it doesn't say. Sizes are in bytes. */
export type Limits = { kinds: readonly string[]; least: number | null; most: number | null; shape: Shape | null };
export type Measured = { kind: string; bytes: number; width: number | null; height: number | null };

/** Some websites count 1000 bytes and some 1024, so a file stays clear of both. */
const [SMALL_K, LARGE_K] = [1000, 1024];
const MM_PER_INCH = 25.4;
const SIZE = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(kb|mb|kib|mib|k|m)\b`;
const RANGE = new RegExp(String.raw`(\d[\d,]*(?:\.\d+)?)\s*(kb|mb|kib|mib)?\s*(?:to|and|-|–|—|~)\s*${SIZE}`, "i");
const ONE_SIZE = new RegExp(SIZE, "gi");
/** Said before a number, these make it the smallest that is allowed. "Not more than" is the other way round. */
const AT_LEAST = /(?<!\b(not|no|never) )\b(more|greater|larger|bigger|higher) than\b|\bat ?least\b|\bmin(imum)?\b|\b(not|no) (be )?(less|smaller|lower) than\b|\babove\b/gi;
const AT_MOST = /\b(not|no|never) (be )?(more|greater|larger|bigger|higher) than\b|\b(?<!\b(not|no) (be )?)(less|smaller|lower) than\b|\bmax(imum)?\b|\bup ?to\b|\bwithin\b|\bunder\b|\bbelow\b|\bnot exceed/gi;
const ACROSS = /(\d+(?:\.\d+)?)\s*(px|pixels?|cm|mm|in(?:ch(?:es)?)?)?\s*(?:\((?:w|h)\w*\)\s*)?(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)\s*(px|pixels?|cm|mm|in(?:ch(?:es)?)?)?/i;
const IS_HEIGHT_FIRST = /\bh(eight)?\b\s*(x|×|\*|by)\s*\bw(idth)?\b/i;
const [SMALLEST_SIDE, LARGEST_SIDE] = [20, 12_000];

const KINDS = ["jpg", "png", "webp", "gif", "bmp", "tiff", "heic", "pdf", "docx", "doc", "odt", "rtf", "txt", "xlsx", "xls", "csv", "pptx", "ppt", "zip", "mp4", "mp3"];
export const PICTURES = ["jpg", "png", "webp", "gif", "bmp", "tiff"];
/** A box for any picture is safest with these. */
const ANY_PICTURE = ["jpg", "png", "webp", "gif"];
const plainKind = (name: string) => name.toLowerCase().replace(/^\./, "").replace(/^jpe?g?$|^jfif$|^pjpeg$/, "jpg").replace(/^tif$/, "tiff");
const TYPES: Record<string, string> = {
  "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "text/plain": "txt", "text/csv": "csv", "application/zip": "zip",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/bmp": "bmp", "image/tiff": "tiff", "image/heic": "heic",
};
export const typeOf = (kind: string) => Object.keys(TYPES).find((type) => TYPES[type] === kind) ?? "application/octet-stream";

function readKinds(says: string, takes: string): string[] {
  const allowed = takes.split(",").map((one) => one.trim().toLowerCase()).filter(Boolean)
    .flatMap((one) => (one === "image/*" ? ANY_PICTURE : one.startsWith(".") ? [plainKind(one)] : TYPES[one] ? [TYPES[one]] : []));
  const named = [...says.matchAll(/\b[a-z0-9]{3,4}\b/gi)].map(([word]) => plainKind(word)).filter((word) => KINDS.includes(word));
  const both = named.filter((kind) => allowed.includes(kind));
  return [...new Set(both.length > 0 ? both : allowed.length > 0 ? allowed : named)];
}

const bytesOf = (amount: string, unit: string, k: number) => Math.round(Number(amount.replaceAll(",", "")) * k ** (/^m/i.test(unit) ? 2 : 1));
const lastAt = (text: string, words: RegExp) => [...text.matchAll(words)].at(-1)?.index ?? -1;
/** Whether the words right before a number make it the smallest allowed, and not the largest. */
const isLeast = (before: string) => lastAt(before, AT_LEAST) > lastAt(before, AT_MOST);

function readSizes(says: string): Pick<Limits, "least" | "most"> {
  const range = RANGE.exec(says);
  if (range) {
    const [, from, fromUnit, to, toUnit] = range;
    const [least, most] = [bytesOf(from, fromUnit ?? toUnit, LARGE_K), bytesOf(to, toUnit, SMALL_K)];
    if (least < most) return { least, most };
  }
  let done = 0;
  return [...says.matchAll(ONE_SIZE)].reduce<Pick<Limits, "least" | "most">>((sofar, { 0: all, 1: amount, 2: unit, index }) => {
    const before = says.slice(done, index);
    done = index + all.length;
    return isLeast(before) ? { ...sofar, least: bytesOf(amount, unit, LARGE_K) } : { ...sofar, most: sofar.most ?? bytesOf(amount, unit, SMALL_K) };
  }, { least: null, most: null });
}

const MM: Record<string, number> = { c: 10, m: 1, i: MM_PER_INCH };
function readShape(says: string): Shape | null {
  const isSide = (side: number) => side >= SMALLEST_SIDE && side <= LARGEST_SIDE;
  const [wide, high] = [/\bwidth\b\D{0,12}(\d{2,5})/i, /\bheight\b\D{0,12}(\d{2,5})/i].map((one) => Number(one.exec(says)?.[1]));
  if (isSide(wide) && isSide(high)) return { width: wide, height: high, rule: "exact" };
  const found = ACROSS.exec(says);
  if (!found) return null;
  const [, first, firstUnit, second, secondUnit] = found;
  const unit = (secondUnit ?? firstUnit ?? "").toLowerCase();
  const sides = IS_HEIGHT_FIRST.test(says) ? [Number(second), Number(first)] : [Number(first), Number(second)];
  if (/^(c|mm|in)/.test(unit)) {
    const [width, height] = sides.map((side) => side * MM[unit[0]]);
    const dpi = Number(/(\d{2,4})\s*(dpi|ppi)/i.exec(says)?.[1]);
    return dpi ? { width: Math.round(width / MM_PER_INCH * dpi), height: Math.round(height / MM_PER_INCH * dpi), rule: "exact" } : { width: Math.round(width), height: Math.round(height), rule: "ratio" };
  }
  if (!sides.every(isSide) || !sides.every(Number.isInteger)) return null;
  const before = says.slice(0, found.index).split(/[.,;\n]/).at(-1) ?? "";
  const rule = lastAt(before, AT_LEAST) < 0 && lastAt(before, AT_MOST) < 0 ? "exact" : isLeast(before) ? "least" : "most";
  return { width: sides[0], height: sides[1], rule };
}

/** What a box takes, from the words at it and from its own list of types. */
export const readLimits = (says: string, takes: string): Limits => ({ kinds: readKinds(says, takes), ...readSizes(says), shape: readShape(says) });

const STARTS: readonly (readonly [string, string])[] = [["ffd8ff", "jpg"], ["89504e47", "png"], ["47494638", "gif"], ["25504446", "pdf"], ["424d", "bmp"], ["49492a00", "tiff"], ["4d4d002a", "tiff"]];
/** A photo that was renamed is still what it was. */
export function kindOf(name: string, data: Buffer): string {
  const start = data.subarray(0, 12);
  if (start.toString("latin1", 0, 4) === "RIFF" && start.toString("latin1", 8, 12) === "WEBP") return "webp";
  return STARTS.find(([bytes]) => start.toString("hex").startsWith(bytes))?.[1] ?? plainKind(name.split(".").at(-1) ?? "");
}

/** Whether a file breaks one of the rules, so that a copy is needed. */
export function misses({ kind, bytes, width, height }: Measured, { kinds, least, most, shape }: Limits): boolean {
  if (kinds.length > 0 && !kinds.includes(kind)) return true;
  if ((most !== null && bytes > most) || (least !== null && bytes < least)) return true;
  if (!shape || width === null || height === null) return false;
  if (shape.rule === "ratio") return Math.abs(width / height - shape.width / shape.height) > 0.02;
  if (shape.rule === "exact") return width !== shape.width || height !== shape.height;
  return shape.rule === "least" ? width < shape.width || height < shape.height : width > shape.width || height > shape.height;
}

const readable = (bytes: number) => (bytes >= SMALL_K ** 2 ? `${(bytes / SMALL_K ** 2).toFixed(1).replace(/\.0$/, "")} MB` : `${Math.max(1, Math.round(bytes / SMALL_K))} KB`);
/** "48 KB, 200 x 230 pixels" */
export const measured = ({ bytes, width, height }: Pick<Measured, "bytes" | "width" | "height">) => [readable(bytes), width && height && `${width} x ${height} pixels`].filter(Boolean).join(", ");
