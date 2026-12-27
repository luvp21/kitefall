/** Something the agent put in a field of a page. */
export type Put = { label: string; value: string };
export type ReadBack = { held: readonly Put[]; lost: readonly (Put & { now: string })[] };

/** A page only shows this much of what a field holds. */
const MAX_SHOWN = 200;
const FIELD = /^\[\d+\] \S+ (.*?) ?\((has|chosen): "(.*?)"(?:, options: .*?)?\)(?: \(answers: (.*)\))?$/;
const plain = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_SHOWN).toLowerCase();
/** Pages put their own spaces and dashes in phone numbers and dates. That is still what was typed. */
const loose = (text: string) => plain(text).replace(/[\s\p{P}]/gu, "") || plain(text);

/** What a field was given last is what it should hold. */
export const withPut = (puts: readonly Put[], put: Put): readonly Put[] => [...puts.filter(({ label }) => label !== put.label), put];

/** Looks at a page again and finds each thing that was put there. Fields that are not on it any more say nothing. */
export function readBack(page: string, puts: readonly Put[]): ReadBack {
  const fields = page.split("\n").flatMap((line) => { const [, own, , now, asks] = FIELD.exec(line) ?? []; return own === undefined ? [] : [{ label: plain(asks ?? own), now }]; });
  const found = puts.flatMap((put) => {
    const same = fields.filter(({ label }) => label === plain(put.label));
    // Two fields with one name can't be told apart, so nothing is said about them.
    return same.length === 1 ? [{ ...put, now: same[0].now }] : [];
  });
  const isHeld = ({ value, now }: Put & { now: string }) => loose(now) === loose(value);
  return { held: found.filter(isHeld).map(({ label, value }) => ({ label, value })), lost: found.filter((put) => !isHeld(put)) };
}

/** Sent back to the agent, which knows whether the page changed it on purpose. */
export const tellLost = (lost: ReadBack["lost"]) => `Not finished yet. The page was read again, and it doesn't hold what you typed:\n${lost.map(({ label, value, now }) => `- ${label}: you typed "${value}", it holds "${now}"`).join("\n")}\n\nPut that right, or say so in the result if the page doesn't take it. Then finish.`;
