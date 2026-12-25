/** What the page says about an element the agent wants to use. */
export type ElementFacts = {
  tag: string;
  type: string;
  label: string;
  /** Facts about the form it belongs to, if any. */
  form: { isSearch: boolean; fields: number } | null;
};

const FINAL_WORDS = /\b(submit|send|pay|buy|purchase|place (your )?order|order now|delete|remove|post|publish|confirm|check ?out|apply|book|transfer|withdraw|unsubscribe|sign ?up|register|create (an )?account|accept|agree|donate|subscribe)\b|जमा|भेजें|भुगतान|हटाएं|खरीदें/i;
const FINAL_LINK_WORDS = /\b(delete|unsubscribe|pay now|buy now|place (your )?order|confirm|log ?out|sign ?out)\b/i;
const PROMISES = /\b(agree|confirm|accept|certify|declare|consent|authori[sz]e|terms)\b|सहमत|घोषणा/i;
const PRIVATE_FIELD = /password|passcode|\botp\b|one.time|\bpin\b|\bcvv\b|\bcvc\b|card number|debit card|credit card|expiry|aadha+r|\bpan\b|account number|\bupi\b|ifsc/i;
const DELETES = /(^|[\s;&|(`])(rm|rmdir|unlink|shred|truncate)\s|-delete\b|rmtree|os\.(remove|unlink)|unlinkSync|rmSync|git\s+(clean|reset\s+--hard|checkout\s+--)/;

/** Why using this element needs the user's yes, or null if it doesn't. Kept in code, so no web page can talk its way past it. */
export function needsYes(action: "click" | "enter", { tag, type, label, form }: ElementFacts): string | null {
  const name = label || "this button";
  if (type === "checkbox" || type === "radio") return PROMISES.test(label) ? `Tick "${name}"` : null;
  if (tag === "a") return FINAL_LINK_WORDS.test(label) ? `Open "${name}"` : null;
  const submits = action === "enter" ? tag !== "textarea" : type === "submit" || type === "image";
  if (submits && form && !form.isSearch && form.fields > 0) return `Submit the form with "${name}"`;
  if (action === "enter") return null;
  if (form?.isSearch) return null;
  return (tag === "button" || type === "button" || type === "submit") && FINAL_WORDS.test(label) ? `Press "${name}"` : null;
}

/** Passwords, card details and government IDs are always left to the user. */
export const isPrivateField = ({ type, label }: Pick<ElementFacts, "type" | "label">) => type === "password" || PRIVATE_FIELD.test(label);

/** Catches the usual ways to delete files. The sandbox is what limits the damage to the work folder. */
export const deletesFiles = (command: string) => DELETES.test(command);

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
