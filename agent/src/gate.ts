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
const FILLS_CART = /\badd\b.{0,80}\bto (your |the |my )?(cart|basket|bag)\b/i;
/** Whether a button puts something in a cart, whatever else its name says. */
export const fillsCart = (label: string) => FILLS_CART.test(label);
/** Filling a cart buys nothing and is easily undone. Only if the whole name says so, and nothing the user would mind sending goes with it. */
export const addsToCart = ({ label, form }: ElementFacts) => ADDS_TO_CART.test(label.trim()) && (!form || form.written === 0);

/** A button that takes the user's money. One that only leads to the page for it, such as "Pay bill", is not. */
export const isPayment = ({ tag, type, label }: Pick<ElementFacts, "tag" | "type" | "label">) => (tag === "button" || type === "submit" || type === "button") && PAYS.test(label.trim());

const LOOKS_UP = /^(search|find|look ?up|show|view|check|track)\b.{0,30}$/i;
const MOST_LOOKED_UP = 2;
/** "Search dues" after one number, and perhaps the letters of a CAPTCHA. Finding something out sends nothing off and is no different from a search box. */
const looksUp = ({ label, form }: ElementFacts) => LOOKS_UP.test(label.trim()) && !FINAL_WORDS.test(label) && !PROMISES.test(label) && form !== null && form.fields <= MOST_LOOKED_UP;

/** Why using this element needs the user's yes, or null if it doesn't. Kept in code, so no web page can talk its way past it. */
export function needsYes(action: "click" | "enter", { tag, type, label, form }: ElementFacts): string | null {
  if (addsToCart({ tag, type, label, form })) return null;
  const name = label || "this button";
  if (type === "checkbox" || type === "radio") return PROMISES.test(label) ? `Tick “${name}”` : null;
  if (tag === "a") return FINAL_LINK_WORDS.test(label) ? `Open “${name}”` : null;
  const submits = action === "enter" ? tag !== "textarea" : type === "submit" || type === "image";
  if (submits && form && !form.isSearch && form.fields > 0 && !looksUp({ tag, type, label, form })) return `Submit the form with “${name}”`;
  if (action === "enter") return null;
  if (form?.isSearch) return null;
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
