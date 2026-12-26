/** Gives up on a page that doesn't answer. What it was doing is left behind. */
export function inTime<Result>(work: Promise<Result>, ms: number): Promise<Result> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("The page stopped answering. Don't open it again: go on without it, or use another website")), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
