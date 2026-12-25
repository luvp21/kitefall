import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";

const settings = z.object({
  isVoiceOn: z.boolean().default(true),
  /** When to remind the user of what is left for them. Empty for never. */
  checkInAt: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/).default("19:00"),
});
export const settingsUpdate = settings.partial();
export type Settings = z.infer<typeof settings>;

function readSettings(text: string): Settings {
  try {
    return settings.parse(JSON.parse(text));
  } catch (cause) {
    console.warn("The settings could not be read, so the usual ones are used:", (cause as Error).message);
    return settings.parse({});
  }
}

export async function openSettings(file: string) {
  let current = readSettings(await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "{}"; throw cause; }));
  return {
    get: () => current,
    async set(update: Partial<Settings>) {
      current = settings.parse({ ...current, ...update });
      await writeFile(file, JSON.stringify(current), { mode: 0o600 });
      return current;
    },
  };
}
