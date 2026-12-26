import { dirname, posix, resolve } from "node:path";
import type { Shared } from "./folders.ts";
import { startOnLinux } from "./jail-linux.ts";
import { startOnMac } from "./jail-mac.ts";
import { isMac } from "./system.ts";

const TIME_LIMIT_MS = 180_000;
const MAX_CAPTURE = 200_000;
const NODE_HOME = resolve(dirname(process.execPath), "..");

export type Ran = { code: number | null; output: string; timedOut: boolean };
type Options = { input?: string | Buffer; args?: string[]; signal?: AbortSignal; timeLimitMs?: number; isPreview?: boolean; /** Locks the work folder, for an agent that may only look. */ isReadOnly?: boolean; /** Folders the user opened for this job. */ shared?: readonly Shared[]; onOutput?: (soFar: string) => void };

/** Where a command finds the work folder. Ubuntu's sandbox gives it a made-up place, while a Mac's can only use the real one. */
export const workPath = (folder: string) => (isMac ? folder : "/work");
/** The same text with Ubuntu's names for the work folder and temporary files, so there is one way to check and show them. */
export const inPlainPlaces = (folder: string, text: string) => (isMac ? text.replaceAll(folder, "/work").replace(/\$TMPDIR\b|\$\{TMPDIR\}/g, "/tmp") : text);

/**
 * Runs a command that can use system programs, the work folder and what the user opened for it, and nothing else on this laptop or the internet.
 * `isPreview` is only for the fixed commands that turn a document into pictures.
 */
export async function run(folder: string, command: string, { input = "", args = [], signal, timeLimitMs = TIME_LIMIT_MS, isPreview = false, isReadOnly = false, shared = [], onOutput }: Options = {}): Promise<Ran> {
  const { child, stop, clean } = isMac ? await startOnMac(folder, NODE_HOME, command, args, { isPreview, isReadOnly, shared }) : startOnLinux(folder, NODE_HOME, command, args, isReadOnly, shared);
  try {
    return await new Promise((done, fail) => {
      let output = "";
      let timedOut = false;
      const collect = (chunk: string) => { output = (output + chunk).slice(-MAX_CAPTURE); onOutput?.(output); };
      const timer = setTimeout(() => { timedOut = true; stop(); }, timeLimitMs);
      const finish = () => { clearTimeout(timer); signal?.removeEventListener("abort", stop); };
      signal?.addEventListener("abort", stop, { once: true });
      if (signal?.aborted) stop();
      // Set here, so a Hindi letter that arrives in two halves is still read as one.
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.stdin.on("error", () => { /* The command finished without reading its input. */ });
      child.on("error", (cause) => { finish(); fail(new Error(`Could not start the sandbox.${isMac ? "" : " Is bubblewrap installed?"}`, { cause })); });
      child.on("close", (code) => { finish(); done({ code, output, timedOut }); });
      child.stdin.end(input);
    });
  } finally {
    await clean().catch((cause) => console.error("Temporary files could not be removed:", cause));
  }
}

/** Ubuntu 24.04 and later block sandboxes made by ordinary programs until bubblewrap is allowed once. */
export const canSandbox = async (folder: string) => (await run(folder, "true", { timeLimitMs: 5000 }).catch(() => null))?.code === 0;

/** The full path of a file in the work folder, as a command sees it. Fails for anything outside it. */
export function insideWork(folder: string, path: string): string {
  const inside = posix.resolve("/work", inPlainPlaces(folder, path));
  if (!inside.startsWith("/work/")) throw new Error("Only files in the work folder can be used. Put helper scripts in .scripts there");
  return workPath(folder) + inside.slice("/work".length);
}

/** The whole text of a file, or null if there is no such file. Fails for files that aren't plain text or are too big to edit safely. */
export async function readText(folder: string, path: string, signal?: AbortSignal): Promise<string | null> {
  const { code, output } = await run(folder, '[ -e "$1" ] || exit 44; cat "$1"', { args: [insideWork(folder, path)], signal });
  if (code === 44) return null;
  if (code !== 0) throw new Error("That file can't be read");
  if (output.length >= MAX_CAPTURE || /[\u0000\ufffd]/.test(output)) throw new Error("That file is too big or isn't text. Use a command instead");
  return output;
}

/** Written from inside the sandbox, so a link planted in the folder can't lead outside it. */
export async function writeFile(folder: string, path: string, content: string, signal?: AbortSignal): Promise<Ran> {
  return run(folder, 'mkdir -p "$(dirname "$1")" && cat > "$1"', { input: content, args: [insideWork(folder, path)], signal });
}
