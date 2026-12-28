/** What the page says about an element the agent wants to use. */
export type { ElementFacts } from "../extension/inpage.js";
import type { ElementFacts } from "../extension/inpage.js";
import { PRIVATE_WORDS } from "../extension/private.js";

const FINAL_WORDS = /\b(submit|send|pay|buy|purchase|place (your )?order|order now|delete|remove|post|publish|confirm|check ?out|apply|book|transfer|withdraw|unsubscribe|sign ?up|register|create (an )?account|accept|agree|donate|subscribe)\b|जमा|भेजें|भुगतान|हटाएं|खरीदें/i;
const FINAL_LINK_WORDS = /\b(delete|unsubscribe|pay now|buy now|place (your )?order|confirm|log ?out|sign ?out)\b/i;
const PAYS = /^pay( now| securely)?$|\bpay\b.{0,20}(₹|\$|€|\brs\b|\binr\b|\d)|(\band|&) pay\b|\bmake (the |a )?payment\b|भुगतान करें/i;
const PROMISES = /\b(agree|confirm|accept|certify|declare|consent|authori[sz]e|terms)\b|सहमत|घोषणा/i;
const PRIVATE_FIELD = new RegExp(PRIVATE_WORDS, "i");
const DELETES = /(^|[\s;&|(`])(rm|rmdir|unlink|shred|truncate)\s|-delete\b|rmtree|os\.(remove|unlink|removedirs)|\.unlink\(|unlinkSync|\brmSync|\brm\(|git\s+(clean|reset\s+--hard|checkout\s+--)/;

const ADDS_TO_CART = /^add\b.{0,80}\bto (your |the |my )?(cart|basket|bag)$/i;
/** The choice between buying once and getting it every month. It only opens that part of the page. */
const isOneTime = ({ type, label }: ElementFacts) => type !== "submit" && /^one-?time purchase\b/i.test(label.trim());
/** Some shops put the keys for a button in its name, such as "Add to cart, shift, alt, K". */
const SHORTCUT = /(,\s*(shift|alt|ctrl|control|option|command|cmd)\b)+(,\s*\w)?\s*$/i;
const FILLS_CART = /\badd\b.{0,80}\bto (your |the |my )?(cart|basket|bag)\b/i;
/** Whether a button puts something in a cart, whatever else its name says. */
export const fillsCart = (label: string) => FILLS_CART.test(label);
/** Filling a cart buys nothing and is easily undone. Only if the whole name says so, and nothing the user would mind sending goes with it. */
export const addsToCart = ({ label, form }: ElementFacts) => ADDS_TO_CART.test(label.replace(SHORTCUT, "").trim()) && (!form || form.written === 0);

/** A button that takes the user's money. One that only leads to the page for it, such as "Pay bill", is not. */
export const isPayment = ({ tag, type, label }: Pick<ElementFacts, "tag" | "type" | "label">) => (tag === "button" || type === "submit" || type === "button") && PAYS.test(label.trim());

/** "Check in" and "Show interest" are not looking something up: they tell someone about the user. */
const LOOKS_UP = /^((modify|edit|change|refine|update|new) (the |my |your )?(search|results)|search|find|look ?up|show(?! (my )?interest)|view|see|check(?![ -]?in\b)|track|filter|sort|refresh|go$|calculate|(get|fetch) (my |the |your )?(bill|dues|details|receipts?|status|report|statement|results?|certificate|list)|खोजें|देखें|શોધો|જુઓ)(?![\p{L}\p{M}]).{0,30}$/iu;
const SEARCHES = /^(search|find|look ?up)(?![\p{L}\p{M}])/iu;
const SAVES_FILE = /^(download|print|export|save (as|to) (a )?(pdf|excel|csv|file|device)|(get|open) (the )?(pdf|receipt)|डाउनलोड|ડાઉનલોડ)(?![\p{L}\p{M}]).{0,40}$/iu;
const MOVES_ON = /^(next|back|previous|go back)( (page|step))?( ?[›»→>])?$/i;
/** Trains from here to there on that day take a few fields. A form with more than this is about the user. */
const MOST_LOOKED_UP = 8;
/** With Enter the form does what its own button says, whatever the field is called. */
export const nameIn = (action: "click" | "enter", { label, form }: ElementFacts) => (action === "enter" ? form?.submit ?? "" : label).trim();

/** Whether a button gives the user a file, such as "Download receipt". */
export const savesFile = (label: string) => SAVES_FILE.test(label.trim()) && !FINAL_WORDS.test(label);
/** A form with nothing in it but a search box. Its button is often only a picture, without a name. */
const onlySearches = ({ form }: ElementFacts) => form?.fields === 1 && SEARCHES.test(form.asks?.[0]?.trim() ?? "");
/** Finding something out, saving a file and going on to the next page send nothing off in the user's name, so nobody is asked about them. */
export function isSimple(action: "click" | "enter", facts: ElementFacts): boolean {
  if (facts.form?.isSearch || addsToCart(facts)) return true;
  const name = nameIn(action, facts);
  if (FINAL_WORDS.test(name) || PROMISES.test(name)) return false;
  return onlySearches(facts) || MOVES_ON.test(name) || ((LOOKS_UP.test(name) || savesFile(name)) && (facts.form?.fields ?? 0) <= MOST_LOOKED_UP);
}

const SIGNS_IN = /^(sign ?in|log ?in|log ?on|साइन इन|लॉग ?इन|સાઇન ઇન|લૉગ ?ઇન)(?![\p{L}\p{M}])/iu;
/** A name, a password, a CAPTCHA and a box or two to tick. A page that is one large form around everything has more. */
const MOST_TO_SIGN_IN = 6;
/** Whether the user signs in here. */
export const isSignIn = ({ form }: Pick<ElementFacts, "form">) => Boolean(form?.asks?.some((field) => field.endsWith("(password)"))) && (form?.fields ?? 0) <= MOST_TO_SIGN_IN;
/** A password goes off by the user's own hand only, also one that Chrome has filled in. */
export function signsIn(action: "click" | "enter", facts: ElementFacts): boolean {
  // Some bus websites have their sign-in, out of sight, in one form with the search. Looking for a bus is no sign-in.
  if (!isSignIn(facts) || (action === "click" && SEARCHES.test(nameIn(action, facts)))) return false;
  return SIGNS_IN.test(nameIn(action, facts)) || action === "enter" || facts.type === "submit" || facts.type === "image";
}

/** What is about the user, or goes to somebody. */
const PERSONAL = /\b(name|e-?mail|phone|mobile|contact|address|message|comments?|aadhaa?r|dob|birth|father|mother|husband|gender|resume|cv|signature|account|card|upi|ifsc|beneficiary|amount)\b|\((textarea|file|password|email|tel)\)|नाम|मोबाइल|पता|નામ|મોબાઇલ|સરનામ/i;
/**
 * A button whose name says neither that it is final nor that it is harmless, such as "Proceed", on a form that asks for nothing
 * personal. Only then may a model say that it just shows something. Final words, money and anything about the user never get that far.
 */
export function isUnclear(action: "click" | "enter", facts: ElementFacts): boolean {
  const { form, type } = facts;
  const name = nameIn(action, facts);
  if (!form?.about || !form.asks || form.asks.length !== form.fields || form.fields === 0 || form.fields > MOST_LOOKED_UP) return false;
  if (!name || type === "checkbox" || type === "radio" || FINAL_WORDS.test(name) || PROMISES.test(name) || PAYS.test(name)) return false;
  return !form.asks.some((field) => PERSONAL.test(field) || PRIVATE_FIELD.test(field));
}

const STARTS_BOOKING = /^(book|reserve)( (now|here|online|tickets?|seats?))?$/i;
const ASKED_FOR_TICKETS = /\b(book|reserve|buy|get)\b.{0,60}\b(tickets?|seats?|berths?)\b/is;
/**
 * "Book now" next to a train only opens the seats, the travellers and the payment, and the user has asked for just that. Only then
 * may a model say so. Not once a form holds something about them, and never for a table or a visit, which are booked with one press.
 */
export const mayLeadOn = (action: "click" | "enter", { label, form }: ElementFacts, said: string): boolean =>
  action === "click" && STARTS_BOOKING.test(label.trim()) && ASKED_FOR_TICKETS.test(said) && !form?.asks?.some((field) => PERSONAL.test(field) || PRIVATE_FIELD.test(field));

/** Why using this element needs the user's yes, or null if it doesn't. Kept in code, so no web page can talk its way past it. */
export function needsYes(action: "click" | "enter", facts: ElementFacts): string | null {
  const { tag, type, label, form } = facts;
  if (addsToCart(facts) || isOneTime(facts)) return null;
  const name = label || "this button";
  if (type === "checkbox" || type === "radio") return PROMISES.test(label) ? `Tick “${name}”` : null;
  if (tag === "a") return FINAL_LINK_WORDS.test(label) ? `Open “${name}”` : null;
  if (isSimple(action, facts)) return null;
  // Enter in a list of choices picks one, and sends nothing.
  const submits = action === "enter" ? tag !== "textarea" && tag !== "select" : type === "submit" || type === "image";
  if (submits && form && form.fields > 0) return `Submit the form with “${name}”`;
  if (action === "enter") return null;
  return (tag === "button" || type === "button" || type === "submit") && FINAL_WORDS.test(label) ? `Press “${name}”` : null;
}

/** Passwords, card details and government IDs are always left to the user. */
export const isPrivateField = ({ type, label }: Pick<ElementFacts, "type" | "label">) => type === "password" || PRIVATE_FIELD.test(label);

/** Words that bind the user, such as "I declare that this is true". */
export const isPromise = (words: string) => PROMISES.test(words);

/** Catches the usual ways to delete files. The sandbox is what limits the damage to the work folder. */
export const deletesFiles = (command: string) => DELETES.test(command);

const SIMPLE_NAME = /^[\p{L}\p{N}_./-]+$/u;
const MAX_NAMED = 3;
const REMOVAL = /(^|[;&|(\n])\s*rm\s+([^;&|)\n]*)/g;

/** What a command deletes, if it only uses plain rm on plainly named files. Null for anything cleverer. */
function plainRemovals(command: string): string[] | null {
  const names = [...command.matchAll(REMOVAL)].flatMap(([, , rest]) => rest.trim().split(/\s+/).filter((name) => !name.startsWith("-")));
  const isPlain = names.length > 0 && names.every((name) => SIMPLE_NAME.test(name)) && !DELETES.test(command.replace(REMOVAL, "$1"));
  return isPlain ? names : null;
}

export function describeDelete(command: string): string {
  const names = plainRemovals(command);
  if (!names) return "Run a command that deletes files";
  return names.length > MAX_NAMED ? `Delete ${names.length} files or folders` : `Delete ${new Intl.ListFormat("en").format(names.map((name) => name.replace(/^\/work\//, "")))}`;
}

/** "cd /tmp && rm -rf name" at the very start, with plain names only. Anything before it, or a pipe or bracket around it, could make it run elsewhere. */
const CLEARS_TMP = /^\s*cd \/tmp\s*&&\s*rm((?:\s+-[rf]+)*(?:\s+[\p{L}\p{N}_][\p{L}\p{N}_.-]*)+)\s*(?:&&|;|\n|$)/u;

/** Whether a command only clears away things in /tmp or files this same task made, which nobody needs to be asked about. */
export function isOwnCleanup(command: string, ownFiles: ReadonlySet<string>): boolean {
  const start = CLEARS_TMP.exec(command);
  if (start && !deletesFiles(command.slice(start[0].length))) return true;
  const movesAround = /\.\.|\bln\b|\bpushd\b/.test(command) || [...command.matchAll(/\bcd\s+([^\s;&|)]+)/g)].some(([, to]) => to !== "/work" && to !== "/work/");
  const names = movesAround ? null : plainRemovals(command);
  return names !== null && names.every((name) => /^\/tmp\/./.test(name) || ownFiles.has(name.replace(/^\/work\//, "").replace(/^\.\//, "")));
}

/** Only public websites. The agent must never reach its own control page or other devices at home. */
export function isPublicUrl(address: string, allowedLocal: readonly string[] = []): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (allowedLocal.includes(url.host)) return true;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host.includes(":")) return !/^(::|fe80|f[cd])/.test(host);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return !/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(host);
  return host.includes(".") && !/\.(localhost|local|internal|lan|home)$/.test(host);
}
