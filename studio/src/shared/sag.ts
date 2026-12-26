/** Something tied to a thread. `at` is its place from 0 to 100, and a cut one weighs nothing. */
export type Load = { at: number; weight: number };

/** How far a thread hangs down at each of its loads when it is held at 0 and 100, in units of its own. This is how a real one hangs: straight between two loads, and level once nothing pulls on it. */
export function sagAt(loads: readonly Load[]): number[] {
  const held = loads.reduce((sum, { at, weight }) => sum + (weight * (100 - at)) / 100, 0);
  return loads.map(({ at }) => loads.filter((load) => load.at < at).reduce((sum, load) => sum - load.weight * (at - load.at), held * at));
}

/** The longer something was put off, the more it weighs. */
export const weightOf = (days: number) => 1 + Math.min(1, Math.log2(1 + days / 7) / 5);

/** The same in pixels, and never lower than `most`. `full` is every load before anything was cut, so the thread rises and never sinks. */
export function sagInPixels(loads: readonly Load[], full: readonly Load[], most: number, perUnit = 1): number[] {
  const deepest = Math.max(0, ...sagAt(full));
  const scale = deepest * perUnit > most ? most / deepest : perUnit;
  return sagAt(loads).map((depth) => Math.round(depth * scale * 10) / 10);
}
