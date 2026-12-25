import { z } from "zod";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

const MAX_TASKS = 6;
const TOOL = defineTool("save_tasks", "Save each separate job the user wants done.", {
  tasks: {
    type: "array",
    items: {
      type: "object",
      properties: {
        title: { type: "string", description: "3 to 6 words, in the user's own language, in English letters" },
        details: { type: "string", description: "Everything the user said about this job, with every name, number, date, file and limit" },
      },
      required: ["title", "details"],
    },
  },
});
const PROMPT = `The user hands over pending work to an agent, often as one messy voice note in Hindi, Hinglish or English.
Split it into separate jobs. Steps of one job stay together as one, and all work on one project or file is one job. Never save the same job twice. Copy shared facts, such as the user's own details, into every job that needs them.
Add nothing they didn't say. If there is no job in it, save an empty list.`;
const saved = z.object({ tasks: z.array(z.object({ title: z.string().trim().min(1).max(120), details: z.string().trim().min(1).max(4000) })) });

type Job = z.infer<typeof saved>["tasks"][number];

/** Letters, vowel signs and numbers only, so capitals, spaces and punctuation don't hide a repeat. */
const essence = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** The model sometimes saves one job twice. Two agents on the same files would undo each other's work. */
export const withoutRepeats = (jobs: readonly Job[]): Job[] =>
  jobs.filter((job, index) => !jobs.slice(0, index).some((earlier) => essence(earlier.title) === essence(job.title) || essence(earlier.details) === essence(job.details)));

/** Turns one voice note or message into separate tasks. */
export async function splitTasks(said: string) {
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: PROMPT }, { role: "user", content: said }], [TOOL], undefined, "save_tasks");
  return withoutRepeats(saved.parse(move?.args).tasks).slice(0, MAX_TASKS);
}
