import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";

const fields = {
  isVoiceOn: z.boolean(),
  /** When to remind the user of what is left for them. Empty for never. */
  checkInAt: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/),
  /** How many things the user wants to finish this week, and what they promised themselves for it. 0 for no goal. */
  weekGoal: z.number().int().min(0).max(50),
  treat: z.string().trim().max(60),
  /** Whether it remembers what the user says about themselves. */
  isRemembering: z.boolean(),
  /** Something the user wrote themselves, so that what is written in their name sounds like them. */
  writing: z.string().trim().max(2000),
};
/** `isInMyChrome` is only ever switched in the extension, as Chrome has to allow it first. */
const settings = z.object({ isInMyChrome: z.boolean().default(false), isVoiceOn: fields.isVoiceOn.default(true), checkInAt: fields.checkInAt.default("19:00"), weekGoal: fields.weekGoal.default(0), treat: fields.treat.default(""), isRemembering: fields.isRemembering.default(true), writing: fields.writing.default("") });
/** Without the usual values, or a change to one setting would put all the others back to them. */
export const settingsUpdate = z.object(fields).partial();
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
