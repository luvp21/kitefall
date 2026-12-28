import type { ElementFacts } from "./gate.ts";

const MAX_FIELDS = 40;
const WORKED = /^(Typed|Chosen|Done)\b/;
const IS_YES = /^(yes|true|on|tick(ed)?|checked|selected|haan|हाँ)$/i;

type Step = (args: Record<string, unknown>) => Promise<string>;
type Deps = { facts: (number: number) => Promise<ElementFacts>; type: Step; choose: Step; tick: Step };
type Field = { element: number; name: string; value: string };

const readFields = (given: unknown): Field[] => (Array.isArray(given) ? given.slice(0, MAX_FIELDS) : []).map((item) => {
  const { element, name, value } = Object(item) as Record<string, unknown>;
  return { element: Number(element), name: String(name ?? ""), value: String(value ?? "") };
});

/** Fills a whole form in one step. Every field goes through the same rules as if it were filled alone, and buttons stay out of it. */
export function createFillIn({ facts, type, choose, tick }: Deps) {
  async function put({ element, name, value }: Field): Promise<string> {
    const field = await facts(element);
    if (field.tag === "select") return choose({ element, name, option: value });
    if (field.type === "radio" || field.type === "checkbox") {
      const isWanted = IS_YES.test(value.trim()) || value.trim().toLowerCase() === field.label.trim().toLowerCase();
      if (!isWanted) return "Only the choice to tick belongs here, with yes as its value.";
      return field.isTicked ? "Done, it was ticked already." : tick({ element, name });
    }
    if (field.type === "file") return "This is an upload box. Use attach_file for it.";
    if (field.tag === "button" || field.type === "submit") return "This is no field to fill in. Use click for it.";
    return type({ element, name, text: value });
  }

  return async ({ fields }: Record<string, unknown>): Promise<string> => {
    const wanted = readFields(fields);
    if (wanted.length === 0) return "Give the fields as a list, each with element, name and value.";
    const problems: string[] = [];
    for (const field of wanted) {
      const told = await put(field).catch((cause: unknown) => (cause instanceof Error ? cause.message : String(cause)).split("\n")[0]);
      if (!WORKED.test(told)) problems.push(`${field.name || `[${field.element}]`}: ${told}`);
    }
    if (problems.length === 0) return `All ${wanted.length} are in. Check them below.`;
    return `${wanted.length - problems.length} of ${wanted.length} are in. Not these:\n${problems.join("\n")}`;
  };
}
