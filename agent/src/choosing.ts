const CHOICES = /^\[(\d+)\] (?:option|choice) (.+?)(?: \(suggested.*\))?$/gm;
const MOST_TOLD = 8;
const LOOKS = 10;
const LOOK_EVERY_MS = 250;

/** The suggestions a page shows, as they stand in what was read of it. */
export const choicesIn = (page: string) => [...page.matchAll(CHOICES)].map(([, number, label]) => ({ number: Number(number), label: label.trim() }));

type Deps = { read: () => Promise<string>; wait?: (ms: number) => Promise<unknown> };

/**
 * A field such as a station or a city only takes one of its own suggestions, and they close as soon as anything else is touched.
 * So the choice comes first. It is held back only once, as a page can also show suggestions nobody has to take.
 */
export function createChoosing({ read, wait = (ms) => new Promise((done) => { setTimeout(done, ms); }) }: Deps) {
  let open: { field: string; labels: readonly string[] } | null = null;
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
    before(label: string): string | null {
      const now = open;
      open = null;
      if (!now || label === now.field || now.labels.some((choice) => choice.startsWith(label) || label.startsWith(choice))) return null;
      return `Not done yet, because the suggestions for “${now.field}” would close and it would be empty again. First press the one that fits: ${now.labels.slice(0, MOST_TOLD).join(", ")}`;
    },
  };
}
