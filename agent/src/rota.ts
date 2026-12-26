/** After a model fails, others are asked for this long before it gets another try. */
const REST_MS = 60_000;

export type Rota = ReturnType<typeof createRota>;

/**
 * Knows which model to ask when one is slow or down. It is shared by all jobs, so when four run at once and a model
 * stops answering, only the first of them has to wait to find that out.
 */
export function createRota(backups: Readonly<Record<string, readonly string[]>>, now: () => number = Date.now) {
  let failedAt: ReadonlyMap<string, number> = new Map();
  const isResting = (model: string) => now() - (failedAt.get(model) ?? -Infinity) < REST_MS;
  const lineFor = (model: string) => [model, ...(backups[model] ?? [])];
  return {
    /** The first in line that isn't resting. If all are, the one that has rested longest. */
    pick(model: string): string {
      const line = lineFor(model);
      return line.find((one) => !isResting(one)) ?? line.reduce((best, one) => ((failedAt.get(one) ?? 0) < (failedAt.get(best) ?? 0) ? one : best));
    },
    /** Whether somebody else could answer right now. */
    hasOther: (model: string, asked: string) => lineFor(model).some((one) => one !== asked && !isResting(one)),
    failed(model: string) { failedAt = new Map([...failedAt, [model, now()]]); },
    answered(model: string) { if (failedAt.has(model)) failedAt = new Map([...failedAt].filter(([one]) => one !== model)); },
  };
}
