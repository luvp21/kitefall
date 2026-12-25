import { z } from "zod";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

const MAX_TASKS = 6;
const MAX_DAYS = 3650;
const TOOL = defineTool("save_tasks", "Save each separate job the user wants done.", {
  tasks: {
    type: "array",
    items: {
      type: "object",
      properties: {
        title: { type: "string", description: "3 to 6 words, in the user's own language, in English letters" },
        details: { type: "string", description: "Everything the user said about this job, with every name, number, date, file and limit" },
        put_off_days: { type: "integer", description: "How many days the user says they have been putting this off: 21 for '3 hafte se', 60 for 'do mahine se'. 0 if they gave no length of time." },
        due: { type: "string", description: "The last date for it, such as 2026-01-31, if they said one. Otherwise empty." },
        repeat: { type: "string", enum: ["now", "once", "daily", "weekdays", "weekly"], description: "now is usual. Use the others only if the user asked for a later or repeating time." },
        time: { type: "string", description: "Local 24-hour time such as 21:00. Empty for now." },
        date: { type: "string", description: "Only for once: the date, such as 2026-01-31. Otherwise empty." },
        weekday: { type: "string", enum: ["", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], description: "Only for weekly" },
      },
      required: ["title", "details", "put_off_days", "due", "repeat", "time", "date", "weekday"],
    },
  },
});
const prompt = () => `Now it is ${new Date().toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short", hour12: false })}.
The user hands over pending work to an agent, often as one messy voice note in Hindi, Hinglish or English.
Split it into separate jobs. Steps of one job stay together as one, and all work on one project or file is one job. Never save the same job twice. Copy shared facts, such as the user's own details, into every job that needs them.
Work only the user can do in person, such as a call, a visit or a payment, is a job too: the agent prepares it for them. Add nothing they didn't say. If there is no job in it, save an empty list.
Work with a deadline is a job that starts now: "kal tak chahiye" has repeat now. "roz raat 9 baje" is daily at 21:00. "kal subah 9 baje karna" is once, on that date at 09:00.`;
const saved = z.object({ tasks: z.array(z.object({ title: z.string().trim().min(1).max(120), details: z.string().trim().min(1).max(4000), repeat: z.enum(["now", "once", "daily", "weekdays", "weekly"]).catch("now"), time: z.string().catch(""), date: z.string().catch(""), weekday: z.string().catch(""),
  put_off_days: z.number().int().min(0).max(MAX_DAYS).catch(0), due: z.iso.date().nullable().catch(null) })) });

type Job = z.infer<typeof saved>["tasks"][number];

/** Letters, vowel signs and numbers only, so capitals, spaces and punctuation don't hide a repeat. */
const essence = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** The model sometimes saves one job twice. Two agents on the same files would undo each other's work. */
export const withoutRepeats = <T extends Pick<Job, "title" | "details">>(jobs: readonly T[]): T[] =>
  jobs.filter((job, index) => !jobs.slice(0, index).some((earlier) => essence(earlier.title) === essence(job.title) || essence(earlier.details) === essence(job.details)));

/** Turns one voice note or message into separate tasks. */
export async function splitTasks(said: string) {
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: prompt() }, { role: "user", content: said }], [TOOL], undefined, "save_tasks");
  return withoutRepeats(saved.parse(move?.args).tasks).slice(0, MAX_TASKS).map(({ put_off_days: putOffDays, ...job }) => ({ ...job, putOffDays }));
}
