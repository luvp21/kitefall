import { z } from "zod";
import { type Tool, defineTool } from "../sarvam.ts";

const MAX_STEPS = 7;
const MAX_POINTS = 6;
const planned = z.object({ steps: z.array(z.object({ text: z.string(), state: z.enum(["todo", "doing", "done"]) })), doneWhen: z.array(z.string()) });
export const savedPlan = planned;
export type Plan = z.infer<typeof planned>;

const text = { type: "string" };
export const PLAN_TOOL = defineTool("plan", "Write down how you will do this job, before anything else. Only for jobs with 3 or more steps. The user sees it. Call it again only if the plan really changes.", {
  steps: { type: "array", items: text, description: "3 to 7 steps, each 2 to 6 words, such as: Compare the four prices" },
  done_when: { type: "array", items: text, description: "2 to 6 things that must be true at the end, which somebody else could check. Take them from what the user asked, with their numbers and limits, such as: The document fits on one page. Add no wishes of your own." },
});

const given = z.object({ steps: z.array(z.string().trim().min(1).max(120)).min(1), done_when: z.array(z.string().trim().min(1).max(240)).catch([]) });
/** Null if it isn't a plan. The first step is where the work starts. */
export function readPlan(args: unknown): Plan | null {
  const parsed = given.safeParse(args);
  if (!parsed.success) return null;
  return { steps: parsed.data.steps.slice(0, MAX_STEPS).map((step, index) => ({ text: step, state: index === 0 ? "doing" : "todo" })), doneWhen: parsed.data.done_when.slice(0, MAX_POINTS) };
}

/** The plan with work now on step `number`, counted from 1. It never goes back, as earlier steps are often touched again. */
export function movedTo(plan: Plan, number: unknown): Plan {
  const now = plan.steps.findIndex(({ state }) => state === "doing");
  if (typeof number !== "number" || !Number.isInteger(number) || number - 1 <= now || number > plan.steps.length) return plan;
  return { ...plan, steps: plan.steps.map((step, index) => ({ ...step, state: index < number - 1 ? "done" : index === number - 1 ? "doing" : "todo" })) };
}
export const allDone = (plan: Plan): Plan => ({ ...plan, steps: plan.steps.map((step) => ({ ...step, state: "done" })) });

const PLAN_STEP = { type: "integer", description: "The number of the step in your plan that this belongs to. Leave it out if there is no plan." };
/** Every tool can say which step it belongs to, so the plan moves along without a single extra call. */
export const withPlanStep = (tools: readonly Tool[]): Tool[] => tools.map((tool) => {
  const parameters = tool.function.parameters as { properties: object };
  return { ...tool, function: { ...tool.function, parameters: { ...parameters, properties: { ...parameters.properties, plan_step: PLAN_STEP } } } };
});
