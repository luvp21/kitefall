import { z } from "zod";
import { TALK_MODEL, defineTool, nextMove } from "./sarvam.ts";

const TOOL = defineTool("share_out", "Say which jobs only the user can do.", {
  jobs: {
    type: "array", description: "Every job, in the order given.",
    items: { type: "object", required: ["number", "who"], properties: { number: { type: "integer" }, who: { type: "string", enum: ["agent", "user"], description: "agent for anything that can be done on a laptop, such as code, tests, letters, forms, emails, research and files. user for studying, calls, visits, exercise, cleaning and talking to people." } } },
  },
  first: { type: "integer", description: "The user's most important job, or 0 if they have none." },
});
const PROMPT = `A user and an AI agent will work side by side. The agent works on a laptop: it fills forms, searches, compares, books up to the final yes, writes letters, documents, slides and code, sorts files, and makes notes from recordings. It takes everything boring.
Pick only the jobs that make sense only if the user does them with their own head, hands or voice: studying or revising for themselves, a phone call, a visit, practice, exercise, cleaning, a personal conversation, or work that must be their own.
A form, an email, a letter, research or a document is never the user's job unless they said they want to do it themselves.`;
const reply = z.object({ jobs: z.array(z.object({ number: z.coerce.number().int(), who: z.enum(["agent", "user"]) })), first: z.coerce.number().int().catch(0) });

/** Splits the pile in two: what only the user can do, and everything boring for Kitefall. */
export async function shareOut<T extends { title: string; details: string }>(jobs: readonly T[]): Promise<{ yours: T[]; ours: T[] }> {
  if (jobs.length === 0) return { yours: [], ours: [] };
  const list = jobs.map(({ title, details }, index) => `${index + 1}. ${title}: ${details}`).join("\n");
  const { move } = await nextMove(TALK_MODEL, [{ role: "system", content: PROMPT }, { role: "user", content: list }], [TOOL], undefined, "share_out");
  const { jobs: sides, first } = reply.parse(move?.args);
  const isTheirs = (job: T) => sides.some(({ number, who }) => who === "user" && jobs[number - 1] === job);
  const yours = jobs.filter(isTheirs).sort((a, b) => Number(jobs[first - 1] === b) - Number(jobs[first - 1] === a));
  return { yours, ours: jobs.filter((job) => !yours.includes(job)) };
}
