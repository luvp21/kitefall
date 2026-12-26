import { readFile, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import { isPrivateField } from "./gate.ts";

const MAX_DETAILS = 60;
const LONG = 25;
/** Contact details and full addresses. A city or college is fine to search for. */
const isTelling = (value: string) => value.includes("@") || value.replace(/\D/g, "").length >= 6 || value.length >= LONG;
export const detail = z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(500) });
export const details = z.array(detail).max(MAX_DETAILS);
export type Detail = z.infer<typeof detail>;

/** Passwords, cards and ID numbers are never kept, whoever asks for it. */
export const canKeep = ({ label }: Pick<Detail, "label">) => !isPrivateField({ type: "text", label });
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}@]+/gu, "");

function decoded(text: string): string {
  try { return decodeURIComponent(text.replaceAll("+", " ")); } catch { return text; }
}

/** The address of a website they use is saved to be opened, but it goes nowhere else. */
const isAddress = (value: string) => /^https?:\/\/\S+$/i.test(value);

/** Whether a web address or search has one of the user's details in it. A page could ask for that to carry them off. */
export const carriesDetails = (text: string, list: readonly Detail[]) =>
  list.some(({ value }) => !(isAddress(value) && text.trim().startsWith(value)) && isTelling(value) && plain(value).length > 0 && plain(decoded(text)).includes(plain(value)));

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
    current = details.parse(update.filter(canKeep));
    await writeFile(`${file}.new`, JSON.stringify(current), { mode: 0o600 });
    await rename(`${file}.new`, file);
    return current;
  }
  return { list: () => current, set, add: (item: Detail) => set([...current.filter(({ label }) => label.toLowerCase() !== item.label.toLowerCase()), item]) };
}
export type Details = Awaited<ReturnType<typeof openDetails>>;
