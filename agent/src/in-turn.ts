/** Runs one thing after the other, so two jobs that end together never write the same file at once. */
export function inTurn() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(run: () => Promise<T>): Promise<T> => {
    const next = last.then(run);
    last = next.catch(() => { /* Whoever asked for it hears about it. */ });
    return next;
  };
}
