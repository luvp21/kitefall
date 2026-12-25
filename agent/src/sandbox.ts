import { spawn } from "node:child_process";
import { dirname, posix, resolve } from "node:path";
import { SANDBOX_USER, TOOLBOX } from "./paths.ts";
import { SKILL_MOUNTS } from "./skills.ts";

const TIME_LIMIT_MS = 180_000;
const MEMORY_LIMIT_KB = 6_000_000;
const MAX_CAPTURE = 200_000;
const NODE_HOME = resolve(dirname(process.execPath), "..");

export type Ran = { code: number | null; output: string; timedOut: boolean };

/** The command sees system programs, the work folder and nothing else: no internet, no home folder, no other programs. */
const jail = (folder: string) => [
  "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64", "--symlink", "usr/bin", "/bin",
  "--ro-bind", "/etc/alternatives", "/etc/alternatives", "--ro-bind", NODE_HOME, "/opt/node",
  // LibreOffice needs fonts, its settings and a user to run as. That user is made up.
  "--ro-bind-try", "/etc/fonts", "/etc/fonts", "--ro-bind-try", "/etc/libreoffice", "/etc/libreoffice", "--ro-bind-try", "/var/lib/libreoffice", "/var/lib/libreoffice", "--ro-bind", SANDBOX_USER, "/etc/passwd",
  "--ro-bind-try", TOOLBOX, "/opt/toolbox", ...SKILL_MOUNTS.flatMap(([from, to]) => ["--ro-bind-try", from, to]),
  "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--bind", folder, "/work", "--chdir", "/work",
  "--unshare-all", "--uid", "1000", "--gid", "1000", "--die-with-parent", "--new-session", "--clearenv",
  "--setenv", "PATH", "/opt/toolbox/bin:/opt/node/bin:/usr/local/bin:/usr/bin", "--setenv", "HOME", "/tmp", "--setenv", "LANG", "C.UTF-8",
];

export function run(folder: string, command: string, { input = "", args = [] as string[], signal, timeLimitMs = TIME_LIMIT_MS, onOutput }: {
  input?: string; args?: string[]; signal?: AbortSignal; timeLimitMs?: number; onOutput?: (soFar: string) => void;
} = {}): Promise<Ran> {
  return new Promise((done, fail) => {
    const child = spawn("bwrap", [...jail(folder), "sh", "-c", `ulimit -v ${MEMORY_LIMIT_KB}; ${command}`, "sh", ...args], { stdio: "pipe" });
    let output = "";
    let timedOut = false;
    const collect = (chunk: string) => { output = (output + chunk).slice(-MAX_CAPTURE); onOutput?.(output); };
    const stop = () => child.kill("SIGKILL");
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
    child.on("error", (cause) => { finish(); fail(new Error("Could not start the sandbox. Is bubblewrap installed?", { cause })); });
    child.on("close", (code) => { finish(); done({ code, output, timedOut }); });
    child.stdin.end(input);
  });
}

/** Ubuntu 24.04 and later block sandboxes made by ordinary programs until bubblewrap is allowed once. */
export const canSandbox = async (folder: string) => (await run(folder, "true", { timeLimitMs: 5000 }).catch(() => null))?.code === 0;

const insideWork = (path: string) => {
  const inside = posix.resolve("/work", path);
  if (!inside.startsWith("/work/")) throw new Error("Only files in the work folder, /work, can be used. Put helper scripts in /work/.scripts");
  return inside;
};

/** The whole text of a file, or null if there is no such file. Fails for files that aren't plain text or are too big to edit safely. */
export async function readText(folder: string, path: string, signal?: AbortSignal): Promise<string | null> {
  const { code, output } = await run(folder, '[ -e "$1" ] || exit 44; cat "$1"', { args: [insideWork(path)], signal });
  if (code === 44) return null;
  if (code !== 0) throw new Error("That file can't be read");
  if (output.length >= MAX_CAPTURE || /[\u0000\ufffd]/.test(output)) throw new Error("That file is too big or isn't text. Use a command instead");
  return output;
}

/** Written from inside the sandbox, so a link planted in the folder can't lead outside it. */
export async function writeFile(folder: string, path: string, content: string, signal?: AbortSignal): Promise<Ran> {
  return run(folder, 'mkdir -p "$(dirname "$1")" && cat > "$1"', { input: content, args: [insideWork(path)], signal });
}
