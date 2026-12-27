import { readFile, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import { isPrivateField } from "./gate.ts";

const MAX_DETAILS = 200;
const LONG = 25;
export const detail = z.object({
  label: z.string().trim().min(1).max(60),
  /** Empty if Kitefall asked and they didn't know or didn't want to say, so that nobody asks again. */
  value: z.string().trim().max(500),
  /** Who it is about, if it is not the user: "Papa". */
  person: z.string().trim().max(40).optional(),
  /** What the user said when Kitefall picked this up, and when. Not there if they typed it in themselves. */
  words: z.string().max(300).optional(), at: z.number().optional(),
});
export const details = z.array(detail).max(MAX_DETAILS);
export type Detail = z.infer<typeof detail>;

/** Passwords, cards and ID numbers are never kept, whoever asks for it. */
export const canKeep = ({ label }: Pick<Detail, "label">) => !isPrivateField({ type: "text", label });
/** What reaches the user or finds their home. It goes only to a job that asks for it. */
export const isContact = ({ label, value }: Pick<Detail, "label" | "value">) => value.includes("@") || value.replace(/\D/g, "").length >= 6 || /address|\bpata\b/i.test(label);
/** Also a full address under another name. A city or a college is fine to search for, however long its name is. */
const isTelling = (item: Detail) => isContact(item) || (item.value.length >= LONG && (/\d/.test(item.value) || item.value.split(",").length > 2));
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}@]+/gu, "");

function decoded(text: string): string {
  try { return decodeURIComponent(text.replaceAll("+", " ")); } catch { return text; }
}

/** The address of a website they use is saved to be opened, but it goes nowhere else. */
const isAddress = (value: string) => /^https?:\/\/\S+$/i.test(value) || /^[a-z\d-]+(\.[a-z\d-]+)+(:\d+)?(\/\S*)?$/i.test(value);
const bare = (address: string) => address.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");

/** Whether a web address or search has one of the user's details in it. A page could ask for that to carry them off. */
export const carriesDetails = (text: string, list: readonly Detail[]) =>
  list.some((item) => !(isAddress(item.value) && bare(text).startsWith(bare(item.value))) && isTelling(item) && plain(item.value).length > 0 && plain(decoded(text)).includes(plain(item.value)));

const wordsIn = (label: string) => label.toLowerCase().replace(/e-mail/g, "email").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
/** A name field is the user's own unless it says whose it is, such as "Father's name" or "User name". */
const OWN_NAME = /^(full|your|my|customer|applicant|student|contact|candidate|member|complete)?name$/;
const isFor = (field: string, label: string) => {
  const [asked, saved] = [wordsIn(field), wordsIn(label)];
  if (OWN_NAME.test(saved.join(""))) return OWN_NAME.test(asked.join(""));
  return saved.length > 0 && saved.every((word) => asked.includes(word)) && asked.length <= saved.length + 2;
};
/** Fields that are still empty although the user saved what goes in them. */
export const leftOut = (empty: readonly string[], list: readonly Detail[]) =>
  empty.flatMap((field) => { const item = list.find(({ label }) => isFor(field, label)); return item ? [{ field, ...item }] : []; });

/** What the user wants to type only once, such as their name and college. Kept in one private file on this laptop. */
export async function openDetails(file: string) {
  const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "[]"; throw cause; });
  let current: readonly Detail[] = details.parse(JSON.parse(text));
  async function set(update: readonly Detail[]) {
    // A page only sends names and answers, so where an unchanged one came from is looked up again.
    const origin = ({ label, value }: Detail) => current.find((old) => old.label === label && old.value === value);
    current = details.parse(update.filter(canKeep).map((item) => ({ ...origin(item), ...item })));
    await writeFile(`${file}.new`, JSON.stringify(current), { mode: 0o600 });
    await rename(`${file}.new`, file);
    return current;
  }
  return {
    /** What is known. */ list: () => current.filter(({ value }) => value !== ""),
    /** What they were asked for and didn't say. */ skipped: () => current.filter(({ value }) => value === ""),
    all: () => current, set, add: (item: Detail) => set([...current.filter(({ label }) => plain(label) !== plain(item.label)), item].slice(-MAX_DETAILS)),
  };
}
export type Details = Awaited<ReturnType<typeof openDetails>>;
