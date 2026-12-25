import { withParts } from "./parts.ts";

export const MAX_PAGES = 8;
const TO_PICTURES = `pdftoppm -jpeg -scale-to 1100 -l ${MAX_PAGES} "$pdf" "$2/page"`;
const OFFICE = `out=$(mktemp -d "\${TMPDIR:-/tmp}/office.XXXXXX") && soffice "-env:UserInstallation=file://\${TMPDIR:-/tmp}/office" --headless --convert-to pdf --outdir "$out" "$1" >/dev/null 2>&1 && pdf=$(ls "$out"/*.pdf) && ${TO_PICTURES}`;
const COMMANDS: Record<string, string> = {
  pptx: OFFICE, docx: OFFICE, xlsx: OFFICE, odt: OFFICE, odp: OFFICE, ods: OFFICE,
  pdf: `pdf="$1" && ${TO_PICTURES}`,
  png: 'python3 -c "import sys; from PIL import Image; i = Image.open(sys.argv[1]).convert(\'RGB\'); i.thumbnail((1400, 1400)); i.save(sys.argv[2] + \'/page-1.jpg\', quality=88)" "$1" "$2"',
};
const typeOf = (path: string) => path.split(".").at(-1)?.toLowerCase().replace(/^jpe?g$|^webp$/, "png") ?? "";

export const canPreview = (path: string) => Object.hasOwn(COMMANDS, typeOf(path));

/** Pictures of a document's first pages, slides or of a chart. */
export async function makePreview(folder: string, path: string, signal?: AbortSignal): Promise<Buffer[]> {
  if (!canPreview(path)) throw new Error("Only PDF, Office files and pictures can be shown");
  return withParts(folder, COMMANDS[typeOf(path)], path, (names, read) => Promise.all(names.slice(0, MAX_PAGES).map(read)), signal, COMMANDS[typeOf(path)] === OFFICE);
}
