import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { join } from "node:path";
import type { Shared } from "./folders.ts";
import { SANDBOX_USER, TOOLBOX } from "./paths.ts";
import { SKILL_MOUNTS } from "./skills.ts";

const MEMORY_LIMIT_KB = 6_000_000;
export type Jailed = { child: ChildProcessWithoutNullStreams; stop: () => void; clean: () => Promise<void> };

/** A folder the user opened, with its hidden files and keys covered up. */
const share = ({ path, at, canChange, hidden }: Shared, isReadOnly: boolean) => [
  canChange && !isReadOnly ? "--bind" : "--ro-bind", path, at,
  ...hidden.flatMap((part) => (part.isFolder ? ["--tmpfs", join(at, part.path), "--remount-ro", join(at, part.path)] : ["--ro-bind", "/dev/null", join(at, part.path)])),
];

/** The command sees system programs, the work folder, what the user opened for it and nothing else: no internet, no home folder, no other programs. */
const jail = (folder: string, nodeHome: string, isReadOnly: boolean, shared: readonly Shared[]) => [
  "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64", "--symlink", "usr/bin", "/bin",
  "--ro-bind", "/etc/alternatives", "/etc/alternatives", "--ro-bind", nodeHome, "/opt/node",
  // LibreOffice needs fonts, its settings and a user to run as. That user is made up.
  "--ro-bind-try", "/etc/fonts", "/etc/fonts", "--ro-bind-try", "/etc/libreoffice", "/etc/libreoffice", "--ro-bind-try", "/var/lib/libreoffice", "/var/lib/libreoffice", "--ro-bind", SANDBOX_USER, "/etc/passwd",
  "--ro-bind-try", TOOLBOX, "/opt/toolbox", ...SKILL_MOUNTS.flatMap(([from, to]) => ["--ro-bind-try", from, to]),
  "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", isReadOnly ? "--ro-bind" : "--bind", folder, "/work", ...shared.flatMap((one) => share(one, isReadOnly)), "--chdir", "/work",
  "--unshare-all", "--uid", "1000", "--gid", "1000", "--die-with-parent", "--new-session", "--clearenv",
  "--setenv", "PATH", "/opt/toolbox/bin:/opt/node/bin:/usr/local/bin:/usr/bin", "--setenv", "HOME", "/tmp", "--setenv", "LANG", "C.UTF-8",
];

/** Starts a command with Bubblewrap. Ending it ends everything it started. */
export function startOnLinux(folder: string, nodeHome: string, command: string, args: readonly string[], isReadOnly = false, shared: readonly Shared[] = []): Jailed {
  const child = spawn("bwrap", [...jail(folder, nodeHome, isReadOnly, shared), "sh", "-c", `ulimit -v ${MEMORY_LIMIT_KB}; ${command}`, "sh", ...args], { stdio: "pipe" });
  return { child, stop: () => void child.kill("SIGKILL"), clean: async () => { /* Its /tmp went with it. */ } };
}
