/** Shorter names, such as "7" or "OK", have to be the same and not just part of the other. */
const LONG_ENOUGH = 4;
/** A line on the page starts with a number and a kind, as in "[1] input To", and some models copy that too. */
const LINE_START = /^\s*(\[\d+\]\s*)?((input|textarea|select|button|link|a|checkbox|radio|combobox|option|choice|tab|menuitem)\s+(?=\S))?/i;
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/**
 * Models sometimes give the number of the line above or below the one they mean, and then the wrong thing goes in the
 * cart. So they also say its name. Text means the two don't fit, and nothing may be done.
 */
export function missed(number: number, label: string, meant: unknown): string | null {
  const [is, said] = [plain(label), typeof meant === "string" ? plain(meant) : ""];
  if (!is || !said || is === said || is === plain(String(meant).replace(LINE_START, ""))) return null;
  const [shorter, longer] = is.length < said.length ? [is, said] : [said, is];
  if (shorter.length >= LONG_ENOUGH && longer.includes(shorter)) return null;
  return `Nothing was done: [${number}] is “${label}”, not “${meant}”. Find the right number in the list below.`;
}
