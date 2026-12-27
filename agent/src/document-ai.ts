import { setTimeout } from "node:timers/promises";
import { z } from "zod";

const JOBS = "https://api.sarvam.ai/doc-ai/v1/job";
/** Sarvam reads up to this many pages in one go. */
export const PAGES_PER_JOB = 20;
const CALL_MS = 90_000;
const LOOK_EVERY_MS = 1000;
const LONGEST_MS = 10 * 60_000;
const ATTEMPTS = 3;
const MAX_WAIT_S = 20;
const OVER = ["completed", "partially_completed", "failed", "rejected", "cancelled"];
/** What it writes for a picture or an empty box. */
const NO_TEXT = "<no_text>";
export const UNREAD = "(this page could not be read)";

/** The languages it reads, by the name the agent uses for them. */
export const SCRIPTS: Record<string, string> = {
  English: "en-IN", Hindi: "hi-IN", Bengali: "bn-IN", Tamil: "ta-IN", Telugu: "te-IN", Marathi: "mr-IN", Gujarati: "gu-IN", Kannada: "kn-IN", Malayalam: "ml-IN", Odia: "od-IN", Punjabi: "pa-IN",
  Assamese: "as-IN", Bodo: "brx-IN", Dogri: "doi-IN", Kashmiri: "ks-IN", Konkani: "kok-IN", Maithili: "mai-IN", Manipuri: "mni-IN", Nepali: "ne-IN", Sanskrit: "sa-IN", Santali: "sat-IN", Sindhi: "sd-IN", Urdu: "ur-IN",
};
export const WRITING = ["printed", "handwritten", "mixed"] as const;
export type Writing = (typeof WRITING)[number];
export type Scan = { data: Buffer; type: "application/pdf" | "image/jpeg" | "image/tiff"; script: string; writing: Writing };

const started = z.object({ job_id: z.string() });
const state = z.object({ status: z.string() });
// The reply also holds a link to the document itself, which is left out here so it can't end up in a log.
const results = z.object({ documents: z.array(z.object({ pages: z.array(z.object({
  page_num: z.number(), blocks: z.array(z.object({ text: z.string().nullish(), reading_order: z.number().nullish() })).nullish(),
})).nullish() })) });

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " };
/** Tables come as HTML. One line for each row is shorter, and just as clear. */
export const asRows = (text: string) => (/<table/i.test(text)
  ? text.replace(/<br\s*\/?>/gi, " ").replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ").replace(/<\/tr>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name]).trim()
  : text.trim());

const problemOf = (status: number) => {
  if (status === 402) return "The Sarvam credits are used up, so the pages can't be read";
  if (status === 401 || status === 403) return "Sarvam didn't accept the key for reading documents";
  if (status === 413) return "That file is too large to be read";
  return status === 400 ? "That file is damaged, empty or of a kind that can't be read" : `Sarvam could not read the document (${status})`;
};

async function ask(path: string, options: RequestInit, signal: AbortSignal): Promise<unknown> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${JOBS}${path}`, { ...options, headers: { "api-subscription-key": key }, signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_MS)]) });
    if (response.ok) return response.json();
    if (attempt === ATTEMPTS || (response.status !== 429 && response.status < 500)) {
      console.error(`Document AI returned ${response.status}:`, (await response.text()).slice(0, 300));
      throw new Error(problemOf(response.status));
    }
    await setTimeout(Math.min(MAX_WAIT_S, Number(response.headers.get("retry-after")) || attempt * 2) * 1000, undefined, { signal });
  }
}

/** Reads up to 20 pages of a scan or photo with Sarvam's Document AI. Returns the text of each page. */
export async function readScan({ data, type, script, writing }: Scan, signal: AbortSignal): Promise<string[]> {
  const form = new FormData();
  // The file's own name may say more than it should, so Sarvam gets a plain one.
  form.set("file", new Blob([new Uint8Array(data)], { type }), `document.${type.split("/")[1]}`);
  form.set("language", script);
  form.set("content_type", writing);
  form.set("output_format", "json");
  const { job_id: id } = started.parse(await ask("/parse", { method: "POST", body: form }, signal));
  const until = Date.now() + LONGEST_MS;
  let status = "";
  while (!OVER.includes(status)) {
    if (Date.now() > until) throw new Error("Reading the document took too long");
    await setTimeout(LOOK_EVERY_MS, undefined, { signal });
    ({ status } = state.parse(await ask(`/${id}/status`, {}, signal)));
  }
  if (!status.endsWith("completed")) throw new Error("Sarvam could not read that document");
  const { documents } = results.parse(await ask(`/${id}/results`, {}, signal));
  return documents.flatMap(({ pages }) => (pages ?? []).toSorted((a, b) => a.page_num - b.page_num)).map(({ blocks }) =>
    (blocks ?? []).toSorted((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)).map(({ text }) => asRows((text ?? "").replaceAll(NO_TEXT, ""))).filter(Boolean).join("\n\n") || UNREAD);
}
