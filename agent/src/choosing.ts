const CHOICES = /^\[(\d+)\] (?:option|choice) (.+?)(?: \(suggested.*\))?$/gm;
const MOST_TOLD = 8;
/** Some websites need three seconds to find a city. */
const LOOKS = 16;
const LOOK_EVERY_MS = 250;
/** A button can look as if it was off and still work. */
const MOST_HELD_BACK = 2;

/** The suggestions a page shows, as they stand in what was read of it. */
export const choicesIn = (page: string) => [...page.matchAll(CHOICES)].map(([, number, label]) => ({ number: Number(number), label: label.trim() }));

type Deps = { read: () => Promise<string>; wait?: (ms: number) => Promise<unknown> };

/**
 * A field such as a station or a city only takes one of its own suggestions, and they close as soon as anything else is touched.
 * So the choice comes first. It is held back only once, as a page can also show suggestions nobody has to take.
 */
export function createChoosing({ read, wait = (ms) => new Promise((done) => { setTimeout(done, ms); }) }: Deps) {
  let open: { field: string; labels: readonly string[] } | null = null;
  let heldBack: readonly string[] = [];
  return {
    /** Waits for the suggestions of a field that was just typed into, and says what to press. */
    async typed(field: string): Promise<string> {
      for (let look = 0; look < LOOKS; look += 1) {
        await wait(LOOK_EVERY_MS);
        const choices = choicesIn(await read());
        if (choices.length === 0) continue;
        open = { field, labels: choices.map(({ label }) => label) };
        return `Typed. “${field}” only takes one of its own suggestions. Press the one that fits now, before you do anything else: ${choices.slice(0, MOST_TOLD).map(({ number, label }) => `[${number}] ${label}`).join(", ")}`;
      }
      return "Typed. No suggestions came for it.";
    },
    /** Why something else can't be done yet, or null. */
    before(label: string, isOff = false): string | null {
      if (isOff && heldBack.filter((earlier) => earlier === label).length < MOST_HELD_BACK) {
        heldBack = [...heldBack, label];
        return `Not pressed, because “${label}” is still greyed out and would do nothing. The page waits for something first, such as the day under a class, a time, a seat or a box to tick. Choose that now, then press this.`;
      }
      const now = open;
      open = null;
      if (!now || label === now.field || now.labels.some((choice) => choice.startsWith(label) || label.startsWith(choice))) return null;
      return `Not done yet, because the suggestions for “${now.field}” would close and it would be empty again. First press the one that fits: ${now.labels.slice(0, MOST_TOLD).join(", ")}`;
    },
  };
}
