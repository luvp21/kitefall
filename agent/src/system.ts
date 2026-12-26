import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const isMac = process.platform === "darwin";
if (!isMac && process.platform !== "linux") throw new Error("Kitefall works on Ubuntu and macOS only");
/** What this laptop runs, in the words the user knows. */
export const SYSTEM = isMac ? "mac" : "ubuntu";

export const CHROME = isMac ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome";
export const CHROME_FLAGS = isMac ? [] : ["--ozone-platform=x11"];
/** The same Chrome, but it draws on no screen. A Mac has nothing like it. */
export const UNSEEN_CHROME_FLAGS = isMac ? [] : ["--ozone-platform=headless"];
/** Where programs live that the user installed, such as ffmpeg. Homebrew uses the first on newer Macs. */
export const PROGRAMS = isMac ? "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" : "/usr/local/bin:/usr/bin";
export const LANGUAGE = isMac ? "en_US.UTF-8" : "C.UTF-8";
/** Opens a folder in Files or Finder, and a web address in the browser. */
export const OPEN_FOLDER = isMac ? "open" : "xdg-open";

const GNOME_IDLE = ["call", "--session", "--dest", "org.gnome.Mutter.IdleMonitor", "--object-path", "/org/gnome/Mutter/IdleMonitor/Core", "--method", "org.gnome.Mutter.IdleMonitor.GetIdletime"];
export const IDLE = isMac ? { program: "/usr/sbin/ioreg", args: ["-r", "-d", "1", "-c", "IOHIDSystem"] } : { program: "gdbus", args: GNOME_IDLE };

/** Reads how long nobody touched the laptop. A Mac counts in billionths of a second, GNOME in thousandths. Null if it didn't say. */
export function readIdle(output: string): number | null {
  const mac = /"HIDIdleTime"\s*=\s*(\d+)/.exec(output)?.[1];
  if (mac !== undefined) return Math.round(Number(mac) / 1e6);
  const gnome = /uint64 (\d+)/.exec(output)?.[1];
  return gnome === undefined ? null : Number(gnome);
}

/** Prints what the microphone hears, as plain 16-bit sound with one channel. */
export const microphone = (rate: number) => (isMac
  ? { program: "ffmpeg", args: ["-nostdin", "-loglevel", "error", "-f", "avfoundation", "-i", ":default", "-ac", "1", "-ar", String(rate), "-f", "s16le", "pipe:1"] }
  : { program: "arecord", args: ["-q", "-t", "raw", "-f", "S16_LE", "-r", String(rate), "-c", "1"] });

/** Memory in use from `vm_stat`, counted the way Activity Monitor does: apps, the system, and what is compressed. */
export function readVmStat(output: string): number {
  const pageSize = Number(/page size of (\d+) bytes/.exec(output)?.[1] ?? 0);
  const pages = (name: string) => Number(new RegExp(`^"?${name}"?:\\s+(\\d+)`, "m").exec(output)?.[1] ?? 0);
  return (pages("Anonymous pages") + pages("Pages wired down") + pages("Pages occupied by compressor")) * pageSize;
}

/** Plays one recording. A Mac's player only takes files, so there it gets one that is removed right after. */
export function playSound(wav: Buffer, signal: AbortSignal): Promise<void> {
  return isMac ? playFile(wav, signal) : playPiped(wav, signal);
}

function playPiped(wav: Buffer, signal: AbortSignal): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn("aplay", ["-q", "-"], { stdio: ["pipe", "ignore", "inherit"] });
    signal.addEventListener("abort", () => child.kill(), { once: true });
    child.stdin.on("error", () => { /* It was told to be quiet halfway. */ });
    child.on("error", fail);
    child.on("close", () => done());
    child.stdin.end(wav);
  });
}

async function playFile(wav: Buffer, signal: AbortSignal): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-say-"));
  try {
    const file = join(folder, "line.wav");
    await writeFile(file, wav, { mode: 0o600 });
    if (signal.aborted) return;
    await new Promise<void>((done, fail) => {
      const child = spawn("/usr/bin/afplay", [file], { stdio: ["ignore", "ignore", "inherit"] });
      signal.addEventListener("abort", () => child.kill(), { once: true });
      child.on("error", fail);
      child.on("close", () => done());
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Python that `npm run tools` fetched for a Mac, whose own is too old. */
export const OWN_PYTHON = join(homedir(), ".kitefall", "python");
