import { lstat, readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { Detail } from "../details.ts";
import { type ElementFacts, isPrivateField } from "../gate.ts";
import { keepAttached } from "../attached.ts";
import { inPlainPlaces } from "../sandbox.ts";
import { findFinished } from "../save-copy.ts";
import type { Surface } from "../surface.ts";
import { type About, type Fitted, fitFile, lookAt } from "./fit-file.ts";
import { PICTURES, kindOf, measured, readLimits, typeOf } from "./limits.ts";

const MOST_BYTES = 25_000_000;
const PHOTO = /photo|passport.?size|\bselfie\b|\bpicture\b|\bportrait\b|profile (image|pic)|फोटो|ફોટો/i;
const SIGNATURE = /signature|\bsign\b|thumb|हस्ताक्षर|સહી/i;
const CV = /\b(cv|resum[eé]|curriculum|bio.?data)\b/i;
/** Papers a person has one of, under the name the website has for them. */
const LASTING = /mark.?sheet|certificate|degree|diploma|transcript/i;
/** What a file can be spoken of as: "my resume" means Riya CV.pdf. */
const THINGS = [PHOTO, SIGNATURE, CV, /mark.?sheet/i, /certificate/i, /degree|diploma/i, /transcript/i, /cover.?letter/i];
/** Every picture from a phone is called this, so the name says nothing. */
const NAMELESS = /from my phone|^(photo|picture|image|img|file|document|scan)?[\W\d_]*$/i;
const FEWEST_LETTERS = 4;
const NO_ODD_LETTERS = /special character|(without|no|not contain|avoid)\b.{0,20}\bspace/i;
const LONGEST_NAME = 60;
/** Copies that were made to fit are kept here, so the user can see what a website got. */
const FITTED = "Fitted";

/** Something the user said, and when. A file that was changed after that is no longer the one they meant. */
type Heard = { text: string; at: number };
type Attached = { label: string; name: string; page: string };
type Options = {
  folder: string; signal: AbortSignal; getSurface: () => Promise<Surface>; page: () => string;
  /** What they said when the job began, and what is saved about them. */ said: string; saved: () => readonly Detail[];
  step: (text: string) => void; ask: (what: string) => Promise<boolean>; notDone: () => string; show: (path: string) => Promise<void>; remember: (item: Detail) => Promise<unknown>;
  fit?: typeof fitFile; look?: typeof lookAt;
};
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const siteIn = (page: string) => { const address = page.replace("URL: ", ""); return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, "") : "this website"; };

export const aboutOf = (label: string): About => (SIGNATURE.test(label) ? "signature" : PHOTO.test(label) ? "photo" : "paper");
/** What a file is remembered as, or null if the box says too little about it. ID papers are never kept in mind. */
export function lastingName(label: string): string | null {
  if (isPrivateField({ type: "text", label })) return null;
  if (SIGNATURE.test(label)) return "Signature file";
  if (CV.test(label)) return "CV file";
  if (PHOTO.test(label)) return "Photo file";
  return LASTING.test(label) ? `${label.replace(/\(.*?\)|[*:]/g, " ").replace(/^\s*upload\b/i, "").replace(/\s+/g, " ").trim().slice(0, 50)} file` : null;
}

/** Whether these words mean this file: by its place, by its whole name, or by what it is. */
export function names(said: string, path: string): boolean {
  if (said.includes(path)) return true;
  const own = basename(path, extname(path));
  if (NAMELESS.test(own)) return false;
  return (own.length >= FEWEST_LETTERS && said.toLowerCase().includes(own.toLowerCase())) || THINGS.some((thing) => thing.test(own.replaceAll("_", " ")) && thing.test(said));
}

/** The name a website gets to see. It ends with what the file really is. */
export function nameFor(path: string, { kind, isCopy }: Pick<Fitted, "kind" | "isCopy">, says: string, takes: string): string {
  const [ending, own] = [extname(path), basename(path, extname(path))];
  const jpg = /\.jpeg\b/i.test(takes) && !/\.jpg\b/i.test(takes) ? "jpeg" : "jpg";
  const wanted = kind === "jpg" ? (!isCopy && takes.toLowerCase().includes(ending.toLowerCase()) ? ending.slice(1) : jpg) : kind;
  const stem = isCopy || NO_ODD_LETTERS.test(says) ? own.normalize("NFKD").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "file" : own;
  return `${stem.slice(0, LONGEST_NAME)}.${wanted}`;
}

const tellNotes = (notes: readonly string[]) => (notes.length > 0 ? ` Tell the user in the result: ${notes.join("; ")}.` : "");
export const USE_ATTACH = "That is an upload box, and pressing it opens nothing. Call attach_file with its number and the user's file.";

/** Puts the user's own files into the upload boxes of websites, in a copy that keeps to what the box takes. */
export function createAttachFile({ folder, signal, getSurface, page, said, saved, step, ask, notDone, show, remember, fit = fitFile, look = lookAt }: Options) {
  let heard: readonly Heard[] = [{ text: said, at: Date.now() }];
  let attached: readonly Attached[] = [];
  let allowed: ReadonlySet<string> = new Set();
  let doubted: ReadonlySet<string> = new Set();

  /** The user sent this file, spoke of it, or gave it for such a box before. Whatever else lies around waits for a yes. */
  async function isTheirIdea(path: string, onDisk: string): Promise<boolean> {
    const { ctimeMs } = await lstat(onDisk);
    const isSaved = saved().some(({ value, at = 0 }) => value === path && ctimeMs <= at);
    return isSaved || heard.some(({ text: words, at }) => ctimeMs <= at && names(words, path));
  }

  async function mayGo(path: string, onDisk: string, facts: ElementFacts): Promise<boolean> {
    const site = siteIn(page());
    const key = `${site} ${path}`;
    const isPrivate = isPrivateField({ type: "text", label: `${facts.label} ${path}` });
    if (allowed.has(key) || (!isPrivate && await isTheirIdea(path, onDisk))) return true;
    // The picture is on the board while they decide.
    await show(path).catch(() => { /* Its name has to do. */ });
    if (!await ask(`Give “${basename(path)}” to ${site}, for “${facts.label || "a file"}”`)) return false;
    allowed = new Set([...allowed, key]);
    return true;
  }

  /** Said once, as a photo in the box for a signature gets the whole form refused. */
  async function doubt(path: string, kind: string, label: string): Promise<string | null> {
    const about = aboutOf(label);
    if (about === "paper" || !PICTURES.includes(kind) || doubted.has(path + label)) return null;
    const { isPaper } = await look(folder, path, signal);
    if (isPaper === null || isPaper === (about === "signature")) return null;
    doubted = new Set([...doubted, path + label]);
    return `Not attached yet. “${basename(path)}” looks like ${isPaper ? "ink on paper, such as a signature or a page, and not like a photo of a person" : "a photo of someone or something, and not like a signature on paper"}. If the user sent another picture, that is probably the one for “${label}”. If you are sure that this is the right one, call it again.`;
  }

  async function keepInMind(label: string, path: string) {
    const name = lastingName(label);
    if (!name || saved().some((item) => item.label === name && item.value === path)) return;
    step(`Remembered for next time: ${name}`);
    await remember({ label: name, value: path, at: Date.now() }).catch((cause: Error) => console.warn("The file was not remembered:", cause.message));
  }

  async function attach(args: Record<string, unknown>): Promise<string> {
    const number = Number(args.element);
    const surface = await getSurface();
    if (!surface.attach) return "Files can't be put into this page. Leave that to the user in your_step.";
    const facts = await surface.facts(number);
    if (facts.type !== "file") return `[${number}] is no upload box. Its line starts with the word upload. If there is none, press the button that adds a file first, and look at the page again.`;
    const path = inPlainPlaces(folder, text(args.path)).replace(/^\/work\//, "").replace(/^\.\//, "");
    const onDisk = path ? await findFinished(folder, path) : null;
    if (!onDisk) return `There is no file called ${path || "that"} in the work folder. What the user sent is in the folder Attached. If it isn't there, ask them to send it, together with everything else that is missing.`;
    const data = await readFile(onDisk);
    if (data.length === 0 || data.length > MOST_BYTES) return data.length === 0 ? "That file is empty." : "That file is larger than 25 MB, which is too much to attach.";
    const [takes, says, kind] = [facts.upload?.takes ?? "", `${text(args.limits)}\n${facts.upload?.says ?? ""}`, kindOf(path, data)];
    const wrongOne = await doubt(path, kind, facts.label);
    if (wrongOne) return wrongOne;
    if (!await mayGo(path, onDisk, facts)) return notDone();
    const fitted = await fit({ folder, path, data, limits: readLimits(says, takes), about: aboutOf(facts.label), signal });
    const name = nameFor(path, fitted, says, takes);
    if (fitted.isCopy) {
      step(`Made “${basename(path)}” fit: ${measured(fitted)}`);
      await show(await keepAttached(folder, name, fitted.data, FITTED)).catch(() => { /* The website still gets it. */ });
    }
    step(`Attaching “${name}”${facts.label ? ` for “${facts.label.slice(0, 40)}”` : ""}`);
    const isMore = args.is_more === true && facts.upload?.isMany === true;
    const holds = await surface.attach({ number, name, type: typeOf(fitted.kind), data: fitted.data.toString("base64"), isMore });
    attached = [...attached.filter(({ label, page: on }) => isMore || label !== facts.label || on !== page()), { label: facts.label, name, page: page() }];
    await keepInMind(facts.label, path);
    const about = fitted.isCopy
      ? ` It is a copy that keeps to the limits: ${measured(fitted)}, made from ${measured({ bytes: data.length, width: null, height: null })}. The user's own file is unchanged.${tellNotes(fitted.notes)}`
      : ` It went as it is: ${measured(fitted)}.`;
    return `Attached “${name}”.${about}${holds.includes(name) ? "" : " The page took it and emptied the box, so look for its name on the page."} If the page now names a limit that was missed, call this again with those words in limits.`;
  }

  return {
    attach,
    /** What the user says while the job goes on may be about a file they just sent. */
    hear(words: string) { heard = [...heard, { text: words, at: Date.now() }]; },
    /** What is in the upload boxes of the page that is open, for the question before it is sent. */
    onPage: () => attached.filter((one) => one.page === page()).map(({ label, name }) => (label ? `${label.replace(/[\s*:]+$/, "")}: ${name}` : name)).join(", "),
  };
}
