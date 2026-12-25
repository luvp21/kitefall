import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";

const settings = z.object({ isVoiceOn: z.boolean().default(true) });
export type Settings = z.infer<typeof settings>;

export async function openSettings(file: string) {
  const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return "{}"; throw cause; });
  let current: Settings = settings.catch({ isVoiceOn: true }).parse((() => { try { return JSON.parse(text); } catch { return {}; } })());
  return {
    get: () => current,
    async set(update: Partial<Settings>) {
      current = { ...current, ...update };
      await writeFile(file, JSON.stringify(current), { mode: 0o600 });
      return current;
    },
  };
}
