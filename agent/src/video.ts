import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { TOOLBOX } from "./paths.ts";
import { LANGUAGE, PROGRAMS } from "./system.ts";

const HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];
const TIME_LIMIT_MS = 180_000;
const MAX_SIZE = "300M";

/** Downloads the sound of one YouTube video into the work folder with yt-dlp, and returns the file's name. */
export async function fetchVideoSound(folder: string, address: string, signal: AbortSignal): Promise<string> {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || !HOSTS.includes(url.hostname)) throw new Error("Only YouTube links work here");
  const temporary = await mkdtemp(join(tmpdir(), "kitefall-video-"));
  try {
    const args = ["--ignore-config", "--js-runtimes", `node:${process.execPath}`, "--no-playlist", "--no-progress", "--restrict-filenames", "--trim-filenames", "80",
      "--max-filesize", MAX_SIZE, "-f", "bestaudio[ext=m4a]/bestaudio", "-o", join(temporary, "%(title)s.%(ext)s"), "--", url.href];
    await new Promise<void>((done, fail) => {
      // It works on the open internet, so it gets no keys and none of the user's settings.
      const child = spawn(join(TOOLBOX, "bin/yt-dlp"), args, { cwd: temporary, env: { PATH: `${dirname(process.execPath)}:${PROGRAMS}`, HOME: temporary, LANG: LANGUAGE }, stdio: ["ignore", "ignore", "pipe"], signal, timeout: TIME_LIMIT_MS });
      let problem = "";
      child.stderr.on("data", (chunk) => { problem = (problem + chunk).slice(-400); });
      child.on("error", (cause) => fail(new Error("The video tools aren't installed. Run: npm run tools", { cause })));
      child.on("close", (code) => (code === 0 ? done() : fail(new Error(`The video could not be fetched: ${problem.trim().split("\n").at(-1)}`))));
    });
    const [name] = await readdir(temporary);
    if (!name) throw new Error("The video is too big or has no sound");
    // Never written over or through something that is already there.
    await copyFile(join(temporary, name), join(folder, name), constants.COPYFILE_EXCL).catch((cause) => { if (cause.code !== "EEXIST") throw cause; });
    return name;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
