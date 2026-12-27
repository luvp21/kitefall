import { access, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { NOTES } from "./know-how.ts";
import { BUILT_IN_SKILLS, OWN_SKILLS } from "./paths.ts";
import { isMac } from "./system.ts";

const MAX_LENGTH = 24_000;
const pattern = z.string().max(300).refine((text) => { try { new RegExp(text, "i"); return true; } catch { return false; } }, "is not a pattern");
/** `when` is a pattern for jobs that always need this skill, so nobody has to think of it first. */
const header = z.object({ name: z.string().regex(/^[\w-]{1,64}$/), description: z.string().min(1).max(1024), when: pattern.optional() });
export type Skill = z.infer<typeof header> & { body: string; /** Written by Kitefall after a job that went well. */ isLearned: boolean };

/** Where each skills folder is inside the sandbox, so a skill can bring its own scripts and templates. */
export const SKILL_MOUNTS = [[BUILT_IN_SKILLS, "/opt/skills/built-in"], [OWN_SKILLS, "/opt/skills/own"]] as const;

async function readSkill(folder: string, mount: string, name: string): Promise<Skill | null> {
  const [text, isLearned] = await Promise.all([readFile(join(folder, name, "SKILL.md"), "utf8").catch(() => null), access(join(folder, name, NOTES)).then(() => true, () => false)]);
  if (text === null) return null;
  const [, top, body] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text) ?? [];
  try {
    return { ...header.parse(parse(top ?? "")), isLearned, body: `(This skill's own files are in ${isMac ? folder : mount}/${name})\n${body}`.slice(0, MAX_LENGTH) };
  } catch (cause) {
    console.warn(`The skill in ${join(folder, name)} was skipped, as its header can't be read:`, (cause as Error).message);
    return null;
  }
}

/** Reads skills in the open Agent Skills format. The user's own win over built-in ones with the same name. */
export async function loadSkills(): Promise<Skill[]> {
  const found = await Promise.all(SKILL_MOUNTS.map(async ([folder, mount]) => {
    const names = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory()).map(({ name }) => name);
    return Promise.all(names.map((name) => readSkill(folder, mount, name)));
  }));
  return [...new Map(found.flat().filter((skill) => skill !== null).map((skill) => [skill.name, skill])).values()];
}

/** The skill a job surely needs. It is handed over with the job, as an agent that forgot to look for it did the work far worse. */
export const surelyNeeded = (skills: readonly Skill[], task: string): Skill | undefined => skills.find(({ when }) => when && new RegExp(when, "i").test(task));
