/** What takes the place of every byte that isn't text, when a website sends a PDF or a picture as if it were text. Nothing can bring those bytes back. */
const LOST = Buffer.from("\uFFFD");
/** By chance this doesn't come up even once in a file of the usual size. */
const MOST_BY_CHANCE = 20;
const IS_NO_TEXT = /\.(pdf|docx|xlsx|pptx|zip|jpe?g|png|webp|gif)$/i;

/** Whether a website sent a file in a way that nobody can open any more. */
export function isDamaged(name: string, data: Buffer): boolean {
  if (!IS_NO_TEXT.test(name)) return false;
  let found = 0;
  for (let at = data.indexOf(LOST); at >= 0 && found <= MOST_BY_CHANCE; at = data.indexOf(LOST, at + LOST.length)) found += 1;
  return found > MOST_BY_CHANCE;
}
export const TOLD_DAMAGED = "the website sends it damaged, so nobody can open it. No other try, tool or browser repairs that. If the work folder has a good copy of the very same file from before, use that one. If not, say it plainly when you finish, give them what the page shows about it, such as its number, date and amount, and leave the file out of files.";
