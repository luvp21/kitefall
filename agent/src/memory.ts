import { z } from "zod";
import { type Detail, canKeep, isContact } from "./details.ts";
import { withoutDashes } from "./language.ts";
import { type Tool, WORK_MODEL, defineTool, nextMove } from "./sarvam.ts";

/** Something the user said about themselves or the people in their life, with their own words for it. */
export type Fact = Detail & { words: string };
/** `isOnly` is true if the message just tells things to know, and asks for nothing to be done. */
export type Told = { facts: Fact[]; isOnly: boolean; /** What they were asked for and would not or could not say. */ notSaid?: string[] };
export const NOTHING_TOLD: Told = { facts: [], isOnly: false };

const text = { type: "string" };
const TOOL: Tool = defineTool("save_facts", "Save what this message says about the user and their life.", {
  facts: { type: "array", description: "Often empty", items: { type: "object", required: ["label", "value", "person", "words"], properties: {
    label: { ...text, description: "What it is, in English, in 1 to 4 words, the way a form asks for it: Full name, Graduation year, Father's name (for papa), HOD, Landlord, Papa's number, Electricity consumer number, Gym days. If they may have several, say which one: Friend Ravi, Machine learning professor" },
    value: { ...text, description: "The answer alone, as short as on a form. Names in English letters, spelled as they wrote them" },
    person: { ...text, description: "Who it is about, if it is someone else, in the user's own word for them, such as Papa or HOD. Empty if it is about the user, which their own course, project or home is, even if someone else is in it" },
    words: { ...text, description: "The exact words of the message it comes from, copied letter by letter" },
  } } },
  not_said: { type: "array", description: "Normally empty. Only if they were asked something and plainly refuse or say they don't know or don't have it, such as \"leave it out\". What they just didn't get to is never in here", items: { type: "object", required: ["label", "words"], properties: {
    label: { ...text, description: "What they were asked for, if it stays true about them, in 1 to 4 words, such as Roll number. Never a time or a date, and nothing about someone they have several of" },
    words: { ...text, description: "The exact words in which they refuse, copied letter by letter" },
  } } },
  is_only_telling: { type: "boolean", description: "True only if the whole message just tells you things to know. False if anything in it should be done, found, written, sent, paid, bought, opened or remembered at a time." },
});
const saved = z.object({
  facts: z.array(z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(200), person: z.string().trim().max(40).catch(""), words: z.string().trim().min(1) }).nullable().catch(null)).catch([]),
  not_said: z.array(z.object({ label: z.string().trim().min(1).max(60), words: z.string().trim().min(1) }).nullable().catch(null)).catch([]),
  is_only_telling: z.boolean().catch(false),
});

const prompt = (known: readonly Detail[], question?: string) => `The user hands their everyday work to an agent that has worked for them for years. They write in any language. Save what this message says about them, and the people and places in their life, that will still be true and useful in half a year. Then nobody ever has to ask them again.
Good to know: name, city, college or company, course, year, roll number, role at work. People by their role, with name, title and language: HOD, manager, landlord, papa, dentist. Who they deal with: electricity company and consumer number, bank's name, internet provider, websites. Their usual days and times. Sizes, food, seats and brands they like. What they have made or done that they may write about again, such as a project.
Many messages are only work, and then the list is empty. Never save:
- the work itself or what is true for this job only: its topic, reason, price, budget, deadline, files, a date, a trip
- what is only true now, such as being ill, busy, away or late
- passwords, codes, card, bank account, UPI or government ID numbers. A roll number, or the customer number at a company, is good to know, also when it comes with a job
- health, religion, caste, politics, money trouble or love, unless they ask you to remember it
- how they want work written or done, as someone else keeps that
- a reminder or a job they ask for, with its time.
- anything you only guess. It has to be in their words. "the dentist" or "papa" alone, with nothing said about them, is no fact${question ? `\nKitefall had asked them: “${question}” The message is their answer, so the question says what the answer is about. An answer that only decides something about this one job is no fact.` : ""}${known.length > 0 ? `\n\nKnown already. If the message changes one of these, use exactly the same label. If it only repeats it, leave it out:\n${known.map((item) => `- ${item.label}${isContact(item) ? "" : `: ${item.value}`}`).join("\n")}` : ""}`;

const essence = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const digits = (value: string) => value.replace(/\D/g, "");
/** A tax number, or something as long as a card. They look like this whatever they are called. */
const isSecret = (value: string) => /\b[A-Z]{5}\d{4}[A-Z]\b/i.test(value) || /(?:\d[ -]?){15,}/.test(value);

/** Reads one message for what it says about the user. It sees only their own words, so no website or file can put anything in their mouth. */
export async function findFacts(said: string, known: readonly Detail[] = [], question?: string, think: typeof nextMove = nextMove): Promise<Told> {
  const { move } = await think(WORK_MODEL, [{ role: "system", content: prompt(known, question) }, { role: "user", content: said }], [TOOL], undefined, "save_facts", () => { /* Streaming keeps the thinking short. */ });
  const read = saved.safeParse(move?.args).data;
  if (!read) return NOTHING_TOLD;
  const isSaid = (words: string) => essence(words) !== "" && essence(said).includes(essence(words));
  const isKnown = ({ label, value }: Fact) => known.some((old) => essence(old.label) === essence(label) && essence(old.value) === essence(value));
  const facts = read.facts
    .flatMap((fact): Fact[] => (fact ? [{ label: withoutDashes(fact.label), value: withoutDashes(fact.value).replace(/\.$/, ""), words: fact.words.slice(0, 300), at: Date.now(), ...(fact.person ? { person: fact.person } : {}) }] : []))
    .filter((fact) => isSaid(fact.words) && digits(said).includes(digits(fact.value)) && canKeep(fact) && !isSecret(fact.value) && !isKnown(fact));
  // Words that told something are no refusal.
  const isRefusal = (words: string) => isSaid(words) && !facts.some((fact) => essence(words).includes(essence(fact.words)) || essence(fact.words).includes(essence(words)));
  return { facts, isOnly: read.is_only_telling, ...(question ? { notSaid: read.not_said.flatMap((item) => (item && isRefusal(item.words) && canKeep(item) ? [withoutDashes(item.label)] : [])) } : {}) };
}

const line = ({ label, value }: Detail) => `- ${label}: ${value}`;

/** What every job knows from the start. Ways to reach the user are only named, and a job that needs one reads it. */
export function tellMemory(list: readonly Detail[], skipped: readonly Detail[] = []): string {
  const refused = skipped.length > 0 ? `\n\nThey were asked for this before, and didn't know or didn't want to say. Do without it, call a person by their role instead, such as Dear Head of Department, and never ask again: ${skipped.map(({ label }) => label).join(", ")}` : "";
  if (list.length === 0) return refused;
  const [contacts, facts] = [list.filter(isContact), list.filter((item) => !isContact(item))];
  return `\n\nWhat you know about this user, from their own words. Work like someone who has been with them for years: put in names, roles and places by yourself, and never ask for or leave open what is here. Use only what fits this job, and don't mention that you know it. It is all about the person you talk to, so say you and your to them, never their name. If they could mean someone else than the one you know, such as another friend, ask which one. What they say in this task counts more:${facts.length > 0 ? `\n${facts.map(line).join("\n")}` : ""}${contacts.length > 0 ? `\nAlso saved, to be read with my_details when a letter, form or message needs it: ${contacts.map(({ label }) => label).join(", ")}` : ""}${refused}`;
}

const words = (value: string) => essence(value).split(" ").filter(Boolean);
/** What the user would be asked for although they said it before. */
export const askedBefore = (question: string, list: readonly Detail[]) => {
  const asked = new Set(words(question));
  return list.filter(({ label }) => words(label).every((word) => asked.has(word)));
};

/** How it sounds when something was remembered: "Landlord: Mr Shah". */
export const written = ({ label, value }: Pick<Detail, "label" | "value">) => `${label}: ${value}`;

/** The user's own writing, for whoever writes in their name. */
export const tellWriting = (sample: string) => (sample.trim() ? `\n\nBelow is something the user wrote themselves. Whenever you write a message, email or letter in their name, let it sound like the same person: how they greet, how long their sentences are, which words they use and how they sign off. What it is about has nothing to do with this job.\n“${sample.trim()}”` : "");

const MOSTLY = 0.5;
/** "My HOD is Dr. Mehta" is no job. The facts have to be most of the message too, so that work is never lost over it. */
export function isOnlyFacts(said: string, { facts, isOnly }: Told, heard: readonly { words: string }[] = []): boolean {
  const covered = [...new Set([...facts, ...heard].map(({ words: part }) => essence(part)))].reduce((sum, part) => sum + part.length, 0);
  return isOnly && facts.length > 0 && covered >= essence(said).length * MOSTLY;
}
