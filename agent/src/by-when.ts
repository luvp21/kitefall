/** Stands in front of the things of a shopping list that the user wants in a cart now. */
export const TO_ORDER = "Everything on the user's shopping list, to put in the cart now:";
/** "Order my list now" says when to start, not when the things have to be there. */
const SAYS_WHEN = /\b(urgent(ly)?|asap|fastest|quickest|no (rush|hurry)|whenever|jaldi|turant|araam se|(by|before|until) (the )?(mon|tues?|wed|thu|fri|sat|sun|week|today|tonight|tomorrow|noon|evening|\d)\w*|(with)?in (an?|\d+|two|three|a few) (min|hour|day|week)\w*|(need|want|chahiye)\b.{0,40}\b(now|today|tonight|tomorrow|abhi|aaj|kal)|(abhi|aaj|kal|parso)( tak| hi)? chahiye)\b|जल्दी|तुरंत|જલ્દી|તરત/iu;
const FEWEST = 2;

/**
 * Fast delivery often has a cart and a payment of its own, so by when the things are needed decides what to pick. That can't be put right
 * afterwards, so it is asked before the shop is open. Null if there is nothing to ask.
 */
export function askByWhen(said: string): string | null {
  const [message, things] = said.split(TO_ORDER);
  if (things === undefined || SAYS_WHEN.test(message) || things.split("\n").filter((line) => line.startsWith("- ")).length < FEWEST) return null;
  return "Not opened yet, because they didn't say by when they need the things on their list, and that decides which ones to take. Ask it now with ask_user: \"Do you need these now, or is two days okay?\", with the choices \"Two days is okay\" and \"I need them now\". Then open the shop.";
}
