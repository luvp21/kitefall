import { readFile } from "node:fs/promises";
import { z } from "zod";
import { type Scan, readScan } from "../document-ai.ts";
import { readDocument } from "../read-document.ts";
import { withParts } from "../parts.ts";
import { type Table, loose, readDate } from "./pattern.ts";

export const MOST_ROWS = 500;
const SHEETS = /\.(xlsx|ods|csv|txt|docx)$/i;
const PAPER = /\.(pdf|jpe?g|png|webp|tiff?|bmp)$/i;
const script = await readFile(new URL("../../sandbox/list.py", import.meta.url), "utf8");
const LIST = `python3 -c '${script.replaceAll("'", "'\\''")}' "$1" "$2"`;
const cells = z.array(z.array(z.string()));

export type List = Table & { /** How many rows didn't fit. */ left: number; /** Pages that Sarvam read, as they were on paper. */ sent: number };
type Options = { signal: AbortSignal; onSending: (pages: number) => void; scan?: (scan: Scan, signal: AbortSignal) => Promise<string[]> };

const isData = (cell: string) => /^[\d\s.,+₹$%-]*\d[\d\s.,-]*$/.test(cell) || readDate(cell) !== null || /@.+\./.test(cell);
const letterOf = (index: number) => (index < 26 ? String.fromCharCode(65 + index) : `${String.fromCharCode(64 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`);

/** Finds the names of the columns, below a title if there is one, and evens out the rows. */
export function asTable(all: readonly (readonly string[])[]): Table {
  const filled = (row: readonly string[]) => row.filter((cell) => cell.trim()).length;
  const widest = Math.max(0, ...all.map(filled));
  const first = all.findIndex((row) => filled(row) >= Math.max(1, Math.ceil(widest * 0.6)));
  if (first < 0) return { headers: [], rows: [] };
  const width = Math.max(...all.slice(first).map(({ length }) => length));
  const even = all.slice(first).map((row) => Array.from({ length: width }, (_, index) => (row[index] ?? "").trim()));
  const hasNames = !even[0].some(isData) && even.length > 1;
  const names = even[0].map((name, index) => (hasNames && name) || `Column ${letterOf(index)}`);
  const kept = names.map((_, index) => index).filter((index) => even.slice(hasNames ? 1 : 0).some((row) => row[index]));
  const headers = kept.map((index) => names[index]);
  // A list on several pages says its column names again on each of them.
  const isRepeated = (row: readonly string[]) => hasNames && row.every((cell, index) => loose(cell) === loose(headers[index]));
  return { headers, rows: even.slice(hasNames ? 1 : 0).map((row) => kept.map((index) => row[index])).filter((row) => row.some(Boolean) && !isRepeated(row)) };
}

/** The line of dashes below the column names. */
const isRule = (row: readonly string[]) => row.every((cell) => /^:?-*:?$/.test(cell));
/** The table in what Sarvam read. It comes with a line of dashes, or without. */
export const tableIn = (text: string) => asTable(text.split("\n").filter((line) => line.includes("|")).map((line) => line.split("|").map((cell) => cell.trim())).filter((row) => !isRule(row)));

/** Reads a list from a sheet, a document, or a photo of one on paper. */
export async function readList(folder: string, path: string, { signal, onSending, scan = readScan }: Options): Promise<List> {
  const isPaper = PAPER.test(path);
  if (!isPaper && !SHEETS.test(path)) throw new Error("A list can be a sheet, a table in a document, or a photo of one");
  let sent = 0;
  let found: Table;
  if (isPaper) {
    const { text } = await readDocument(folder, path, { signal, script: "en-IN", writing: "mixed", isEveryPage: true, onSending: (pages) => { sent = pages; onSending(pages); }, read: scan });
    found = tableIn(text);
  } else {
    found = asTable(await withParts(folder, LIST, path, async (_, open) => cells.parse(JSON.parse((await open("list.json")).toString("utf8"))), signal));
  }
  if (found.headers.length < 1 || found.rows.length < 2) throw new Error("No list with at least two rows was found in there");
  return { headers: found.headers, rows: found.rows.slice(0, MOST_ROWS), left: Math.max(0, found.rows.length - MOST_ROWS), sent };
}
