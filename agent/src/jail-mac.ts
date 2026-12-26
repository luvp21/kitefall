import { spawn } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { Opened } from "./folders.ts";
import type { Jailed } from "./jail-linux.ts";
import { TOOLBOX } from "./paths.ts";
import { SKILL_MOUNTS } from "./skills.ts";
import { LANGUAGE, OWN_PYTHON, PROGRAMS } from "./system.ts";

const OFFICE = "/Applications/LibreOffice.app";
/** Programs, libraries and fonts. Nothing here belongs to the user. */
const SYSTEM_FOLDERS = ["/usr", "/bin", "/sbin", "/System", "/opt/homebrew", "/Library/Apple", "/Library/Developer", "/Library/Fonts", "/Library/Frameworks", OFFICE,
  "/private/etc", "/private/var/db/timezone", "/private/var/db/dyld", "/private/var/select"];
/** Ways to ask macOS to start or control something outside the sandbox. */
const OUTSIDE = ["/bin/launchctl", "/usr/bin/open", "/usr/bin/osascript", "/usr/bin/security", "/usr/bin/at", "/usr/bin/crontab"];
/** Short, because the name of a socket LibreOffice makes in it may have at most 104 characters. */
const TEMPORARY = "/private/tmp/kitefall-";
/** LibreOffice can't open Word files without this. Apps are opened through it, so only Kitefall's own preview command gets it, never one the agent wrote. */
const OFFICE_RULE = '(allow mach-lookup (global-name "com.apple.coreservices.launchservicesd"))';
const quote = (path: string) => `"${path.replace(/[\\"]/g, "\\$&")}"`;
const parentsOf = (path: string): string[] => (path === "/" ? [] : [dirname(path), ...parentsOf(dirname(path))]);

/**
 * Rules for macOS's own sandbox. Everything is refused unless it is listed, so there is no internet, home folder, keychain,
 * clipboard or way to control other apps. Later rules win over earlier ones.
 */
export function writeRules(work: string, temporary: string, readable: readonly string[], isReadOnly = false, shared: readonly Opened[] = []): string {
  const folders = [...SYSTEM_FOLDERS, ...readable, work, temporary, ...shared.map(({ path }) => path)];
  const changeable = isReadOnly ? [] : [work, ...shared.filter(({ canChange }) => canChange).map(({ path }) => path)];
  // Programs look at each folder on the way to a file. They learn that it exists, but not what else is in it.
  const parents = [...new Set(folders.flatMap(parentsOf))];
  return `(version 1)
(deny default)
(allow process-exec)
(deny process-exec ${OUTSIDE.map((path) => `(literal ${quote(path)})`).join(" ")})
(allow process-fork)
(allow signal (target same-sandbox))
(allow process-info* (target same-sandbox))
(allow sysctl-read)
(allow ipc-posix-sem)
(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.fonts") (global-name "com.apple.FontObjectsServer"))
(allow file-read-metadata ${parents.map((path) => `(literal ${quote(path)})`).join(" ")} (literal "/tmp") (literal "/var") (literal "/etc"))
(allow file-read-data (literal "/"))
(allow file-read* ${folders.map((path) => `(subpath ${quote(path)})`).join(" ")})
(allow file-read* (literal "/dev/null") (literal "/dev/zero") (literal "/dev/random") (literal "/dev/urandom") (subpath "/dev/fd"))
(allow file-write-data (literal "/dev/null") (literal "/dev/zero") (subpath "/dev/fd"))
(allow file-ioctl (literal "/dev/null"))
(allow file-write* ${[...changeable, temporary].map((path) => `(subpath ${quote(path)})`).join(" ")})
${shared.map(({ path }) => coverUp(path)).join("\n")}${shared.length > 0 ? `\n${ownAgain(work, temporary, isReadOnly)}` : ""}
${ownSockets(temporary)}`;
}

/** The work folder may be inside a folder the user opened, and nothing in it is covered up. */
const ownAgain = (work: string, temporary: string, isReadOnly: boolean) => `(allow file-read* (subpath ${quote(work)}) (subpath ${quote(temporary)}))
(allow file-write* ${isReadOnly ? "" : `(subpath ${quote(work)}) `}(subpath ${quote(temporary)}))`;
/** Hidden files and keys in a folder the user opened stay out of sight. */
const coverUp = (path: string) => `(deny file-read* file-write* (require-all (subpath ${quote(path)}) (require-any (regex #"/\\.[^/]+") (regex #"/id_(rsa|dsa|ecdsa|ed25519)") (regex #"\\.(kdbx?|pem|p12|pfx|ppk|jks|keystore)$"))))`;

/** Lets programs talk to each other through a socket in their own temporary folder. This reaches no network. */
const ownSockets = (temporary: string) => `(allow system-socket (socket-domain AF_UNIX))
(allow network-bind (local unix-socket (subpath ${quote(temporary)})))
(allow network-outbound (remote unix-socket (subpath ${quote(temporary)})))`;

const real = (path: string): Promise<string> => realpath(path, "utf8").catch(() => path);

/** Starts a command in macOS's own sandbox, with a folder for temporary files that is removed afterwards. */
export async function startOnMac(folder: string, nodeHome: string, command: string, args: readonly string[], { isPreview, isReadOnly, shared }: { isPreview: boolean; isReadOnly: boolean; shared: readonly Opened[] }): Promise<Jailed> {
  const [work, temporary] = await Promise.all([realpath(folder, "utf8"), mkdtemp(TEMPORARY).then((path) => realpath(path, "utf8"))]);
  const readable = await Promise.all([nodeHome, TOOLBOX, OWN_PYTHON, ...SKILL_MOUNTS.map(([from]) => from)].map(real));
  const env = {
    PATH: `${TOOLBOX}/bin:${nodeHome}/bin:${PROGRAMS}:${OFFICE}/Contents/MacOS`, HOME: temporary, TMPDIR: temporary, LANG: LANGUAGE,
    // Python would otherwise try to keep compiled copies next to its own files.
    PYTHONDONTWRITEBYTECODE: "1",
    // LibreOffice puts its socket here, as it can't use /tmp.
    OSL_SOCKET_PATH: temporary,
  };
  // Its own process group, so that ending it also ends whatever it started.
  const child = spawn("/usr/bin/sandbox-exec", ["-p", `${writeRules(work, temporary, readable, isReadOnly, shared)}${isPreview ? `\n${OFFICE_RULE}` : ""}`, "/bin/sh", "-c", command, "sh", ...args], { cwd: work, env, stdio: "pipe", detached: true });
  const stop = () => {
    try {
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "ESRCH") throw cause; // It had ended by itself.
    }
  };
  return { child, stop, clean: async () => { stop(); await rm(temporary, { recursive: true, force: true }); } };
}
