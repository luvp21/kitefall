/** Something tied to a thread. `at` is its place from 0 to 100, and a cut one weighs nothing. The app's own line hangs the same way. */
export type Load = { at: number; weight: number };

/** How far a thread hangs down at each of its loads when it is held at 0 and 100, in units of its own: straight between two loads, and level once nothing pulls on it. */
export function sagAt(loads: readonly Load[]): number[] {
  const held = loads.reduce((sum, { at, weight }) => sum + (weight * (100 - at)) / 100, 0);
  return loads.map(({ at }) => loads.filter((load) => load.at < at).reduce((sum, load) => sum - load.weight * (at - load.at), held * at));
}

/** The same in pixels. `full` is every load before anything was cut, so the thread rises and never sinks. */
export function sagInPixels(loads: readonly Load[], full: readonly Load[], most: number): number[] {
  const deepest = Math.max(1, ...sagAt(full));
  return sagAt(loads).map((depth) => Math.round((depth / deepest) * most * 10) / 10);
}
