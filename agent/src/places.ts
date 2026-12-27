import { missed } from "./aim.ts";
import { isPrivateField, isSignIn } from "./gate.ts";
import type { Surface } from "./surface.ts";

const FIELDS = ["input", "select", "textarea"];

/** What the page says about the place a model means. Null if the number doesn't fit the name it gave, as then it means another one. */
async function factsAt(page: Surface, element: unknown, name: unknown) {
  if (typeof element !== "number" || !Number.isInteger(element) || element < 1) return null;
  const facts = await page.facts(element).catch(() => null);
  return facts && !missed(element, facts.label, name) ? { element, facts } : null;
}

/** The place for the circle, and whether the user signs in there. A CAPTCHA is found without a number. */
export async function placeOf(page: Surface, element: unknown, name: unknown): Promise<{ number: number | null; isToSignIn: boolean }> {
  const at = await factsAt(page, element, name);
  if (!at) return { number: null, isToSignIn: false };
  return { number: await page.robotCheck().catch(() => null) ? null : at.element, isToSignIn: isSignIn(at.facts) };
}

/** The field a question is about. What the user types into a private one is never passed on. */
export async function fieldOf(page: Surface, element: unknown, name: unknown): Promise<number | null> {
  const at = await factsAt(page, element, name);
  return at && FIELDS.includes(at.facts.tag) && !isPrivateField(at.facts) ? at.element : null;
}
