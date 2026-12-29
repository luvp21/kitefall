import { lookup } from "node:dns/promises";
import { MAX_FILE, keepAttached, readName } from "./attached.ts";
import { TOLD_DAMAGED, isDamaged } from "./damaged.ts";
import { isPublicUrl } from "./gate.ts";
import { run } from "./sandbox.ts";

/** Where a file from a website goes, inside the work folder. */
export const DOWNLOADED = "Downloaded";
/** Chrome adds a number when the user's own folder has the file already. Without it, the same file is known again here. */
const CHROME_COUNT = / ?\(\d+\)(?=\.[^.]+$)/;
export const keepDownloaded = (folder: string, name: string, data: Buffer) => keepAttached(folder, name.replace(CHROME_COUNT, ""), data, DOWNLOADED);
const MAX_HOPS = 5;
/** How long a website may send nothing. As long as a file keeps coming, a slow connection is no reason to give up. */
const QUIET_MS = 30_000;
const LONGEST_MS = 10 * 60_000;
const MAX_PAGES = 60;
/** A syllabus or a set of rules is long, and what matters may be in the middle. */
const MAX_TEXT = 30_000;
/** Fewer letters than this on a page, and it is a picture of a page. */
const LETTERS_ON_A_PAGE = 40;
const OFFICE = "application/vnd.openxmlformats-officedocument.";
const KINDS: Readonly<Record<string, string>> = {
  "application/pdf": "pdf", [`${OFFICE}wordprocessingml.document`]: "docx", [`${OFFICE}spreadsheetml.sheet`]: "xlsx", [`${OFFICE}presentationml.presentation`]: "pptx",
  "text/csv": "csv", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
};
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; Kitefall)", Accept: "application/pdf,*/*;q=0.8" };
const ENDS_LIKE_A_FILE = /\.(pdf|docx|xlsx|pptx|odt|ods|odp|csv)$/i;

const typeOf = (header: string | null | undefined) => (header ?? "").split(";")[0].trim().toLowerCase();
/** Whether an address leads to a document and not to a page, as far as its name tells. */
export const isWebFile = (url: string) => URL.canParse(url) && ENDS_LIKE_A_FILE.test(new URL(url).pathname);
export const isFileType = (contentType: string | null | undefined) => typeOf(contentType) in KINDS;

/** A public name may still point at this laptop or at a device at home. */
async function leadsOutside(url: URL, allowedLocal: readonly string[]): Promise<boolean> {
  if (!isPublicUrl(url.href, allowedLocal)) return false;
  if (allowedLocal.includes(url.host)) return true;
  const places = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
  return places.every(({ address, family }) => isPublicUrl(family === 6 ? `http://[${address}]/` : `http://${address}/`));
}

const decoded = (text: string) => { try { return decodeURIComponent(text); } catch { return text; } };
/** The name the website gives the file, or else the end of its address. */
export function nameFrom(url: URL, disposition: string | null, contentType: string | null): string {
  const given = /filename\*=(?:UTF-8'')?"?([^";]+)/i.exec(disposition ?? "")?.[1] ?? /filename="?([^";]+)/i.exec(disposition ?? "")?.[1];
  const name = decoded(given ?? url.pathname.split("/").at(-1) ?? "").trim() || url.hostname;
  const kind = KINDS[typeOf(contentType)];
  // What it is counts for more than what it is called.
  if (!kind || readName(name)?.kind === kind) return name;
  return `${readName(name)?.stem ?? name.replace(/\.[a-z0-9]{1,5}$/i, "")}.${kind}`;
}

/** Some public offices leave out a part of their certificate. Chrome finds it by itself, a plain download can't, and trying again doesn't help. */
const IS_CERTIFICATE = /CERT|SIGNATURE|ISSUER/;
const whyNot = (cause: Error) => {
  const code = String((cause.cause as { code?: unknown } | undefined)?.code ?? "");
  return IS_CERTIFICATE.test(code) ? "This website's certificate is incomplete, so files can only be fetched from it in Chrome. Open the address with open_url, or press its download link there" : `The website could not be reached${code ? ` (${code})` : ""}`;
};

/** A stop that comes only once nothing has happened for a while. */
function whileItComes(signal?: AbortSignal) {
  const stop = new AbortController();
  const wait = () => setTimeout(() => stop.abort(new Error("The website stopped sending the file")), QUIET_MS);
  let timer = wait();
  return {
    limit: AbortSignal.any([stop.signal, AbortSignal.timeout(LONGEST_MS), ...(signal ? [signal] : [])]),
    stillComing: () => { clearTimeout(timer); timer = wait(); },
    end: () => clearTimeout(timer),
  };
}

async function readUpTo(response: Response, stillComing: () => void): Promise<Buffer> {
  if (Number(response.headers.get("content-length") ?? 0) > MAX_FILE) throw new Error("That file is larger than 25 MB");
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    stillComing();
    size += part.length;
    if (size > MAX_FILE) throw new Error("That file is larger than 25 MB");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

type Options = { /** The work folder. */ folder: string; allowedLocal: readonly string[] };
export type WebFiles = ReturnType<typeof createWebFiles>;

/** Documents on public websites, read or kept without opening them anywhere but in the sandbox. */
export function createWebFiles({ folder, allowedLocal }: Options) {
  type Got = { name: string; kind: string; data: Buffer };
  async function get(address: string, signal?: AbortSignal): Promise<Got> {
    const { end, ...wait } = whileItComes(signal);
    return await follow(address, wait).finally(end);
  }
  async function follow(address: string, { limit, stillComing }: Omit<ReturnType<typeof whileItComes>, "end">): Promise<Got> {
    let url = new URL(address);
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      // Every stop on the way is checked, not only the first.
      if (!await leadsOutside(url, allowedLocal)) throw new Error("Only files on public websites can be read");
      const response = await fetch(url, { redirect: "manual", signal: limit, headers: HEADERS }).catch((cause) => { limit.throwIfAborted(); throw new Error(whyNot(cause), { cause }); });
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) { await response.body?.cancel(); url = new URL(next, url); continue; }
      if (!response.ok) { await response.body?.cancel(); throw new Error(`The website answered with ${response.status}`); }
      const contentType = response.headers.get("content-type");
      if (typeOf(contentType) === "text/html") { await response.body?.cancel(); throw new Error("That is a web page and not a file. Open it with open_url"); }
      const name = nameFrom(url, response.headers.get("content-disposition"), contentType);
      const kind = readName(name)?.kind;
      if (!kind) { await response.body?.cancel(); throw new Error("Only PDFs, Office files, tables, text and pictures can be fetched"); }
      const data = await readUpTo(response, stillComing);
      if (kind === "pdf" && !data.subarray(0, 1024).includes("%PDF-")) throw new Error("That isn't really a PDF");
      if (isDamaged(name, data)) throw new Error(`It can't be used: ${TOLD_DAMAGED}`);
      return { name, kind, data };
    }
    throw new Error("That address leads on and on");
  }

  async function textOf(kind: string, data: Buffer, signal?: AbortSignal): Promise<string> {
    if (["csv", "txt", "md"].includes(kind)) return data.toString("utf8");
    const command = kind === "pdf" ? `pdftotext -layout -l ${MAX_PAGES} - -` : 'place=$(mktemp -d) && cat > "$place/file.$1" && markitdown "$place/file.$1"';
    const { code, output } = await run(folder, command, { input: data, args: [kind], isReadOnly: true, signal });
    if (code !== 0) throw new Error("The text of that file can't be read");
    return output;
  }

  return {
    /** What the file says, in the same form as a page that was read. */
    async read(address: string, signal?: AbortSignal): Promise<string> {
      try {
        const { name, kind, data } = await get(address, signal);
        const about = `## ${name}\n${address}\n`;
        if (["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff"].includes(kind)) return `${about}(A picture. Keep it with save_from_web, then use read_document.)`;
        const raw = await textOf(kind, data, signal);
        const pages = kind === "pdf" ? raw.split("\f").length - 1 : 1;
        if (kind === "pdf" && raw.replace(/\s/g, "").length < LETTERS_ON_A_PAGE * pages) return `${about}(A scan of ${pages === 1 ? "1 page" : `${pages} pages`}, so there is no text in it. Keep it with save_from_web, then use read_document.)`;
        const text = raw.replace(/[ \t]{3,}/g, "   ").replace(/\s*\n\s*\n\s*/g, "\n\n").trim();
        const rest = text.length > MAX_TEXT || pages >= MAX_PAGES;
        return `${about}${text.slice(0, MAX_TEXT)}${rest ? "\n(There is more. Keep the file with save_from_web and search in it with a command.)" : ""}`;
      } catch (cause) {
        signal?.throwIfAborted();
        return `## ${address}\n(It could not be read: ${(cause as Error).message.split("\n")[0]})`;
      }
    },
    /** Puts it in the work folder and tells where. */
    async keep(address: string, signal?: AbortSignal): Promise<string> {
      const { name, data } = await get(address, signal);
      return keepDownloaded(folder, name, data);
    },
  };
}
