const DECEMBER = 11;
const JANUARY = 0;

/** The one line of the page, in the words of the season. It is read in India, whatever clock the server has. */
export function headlineOn(now: Date): { text: string; next: number } {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  if (month - 1 === DECEMBER) return { text: `Don’t carry it into ${year + 1}`, next: year + 1 };
  if (month - 1 === JANUARY) return { text: `What did you carry into ${year}?`, next: year + 1 };
  return { text: "What have you been putting off?", next: year + 1 };
}
