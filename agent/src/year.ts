/** What the time of year says. The agent, the board and the bot all use this file. */
const DECEMBER = 11;
const JANUARY = 0;
const LAST_DAY = 31;

/** How much of the year is left, in its last month. Null in all the others, when nobody counts. */
export function untilNewYear(now = Date.now()): { next: number; text: string } | null {
  const today = new Date(now);
  if (today.getMonth() !== DECEMBER) return null;
  const year = today.getFullYear();
  const days = LAST_DAY - today.getDate();
  return { next: year + 1, text: days === 0 ? `Last day of ${year}` : `${days} ${days === 1 ? "day" : "days"} left in ${year}` };
}

/** The one line everything is built around. */
export function headline(now = Date.now()): string {
  const end = untilNewYear(now);
  if (end) return `Don’t carry it into ${end.next}`;
  const today = new Date(now);
  return today.getMonth() === JANUARY ? `What did you carry into ${today.getFullYear()}?` : "What have you been putting off?";
}

/** What was finished, in the words of the season: "won’t carry into 2027" in December, and "didn’t" once it is January. */
export function letGo(now = Date.now()): string {
  const end = untilNewYear(now);
  if (end) return `won’t carry into ${end.next}`;
  const today = new Date(now);
  return today.getMonth() === JANUARY ? `didn’t carry into ${today.getFullYear()}` : "let go";
}
