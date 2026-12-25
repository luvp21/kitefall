// Tries LibreOffice under the Mac sandbox with different rules, and prints what macOS refused.
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OFFICE_SERVICES, writeRules } from "../agent/src/jail-mac.ts";

const folder = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), name)));
const EXTRAS: Record<string, string> = {
  "as shipped": "",
  "more shared memory": "(allow ipc-posix-shm*)",
  "graphics": "(allow iokit-open*) (allow ipc-posix-shm*)",
  "preferences": "(allow user-preference-read) (allow ipc-posix-shm*)",
  "every service (only to learn from)": "(allow mach-lookup) (allow ipc-posix-shm*) (allow iokit-open*) (allow user-preference-read)",
  "every service and file (only to learn from)": "(allow mach*) (allow ipc*) (allow iokit*) (allow user-preference*) (allow file-read*) (allow sysctl*) (allow system*)",
};
for (const [name, extra] of Object.entries(EXTRAS)) {
  const [work, temporary] = [folder("office-work-"), folder("office-tmp-")];
  writeFileSync(join(work, "a.csv"), "a,b\n1,2\n");
  const { status, signal, stdout, stderr } = spawnSync("/usr/bin/sandbox-exec", ["-p", `${writeRules(work, temporary, [], OFFICE_SERVICES)}\n${extra}`, "/Applications/LibreOffice.app/Contents/MacOS/soffice", `-env:UserInstallation=file://${temporary}/office`, "--headless", "--convert-to", "pdf", "--outdir", work, join(work, "a.csv")],
    { cwd: work, env: { HOME: temporary, TMPDIR: temporary, PATH: "/usr/bin:/bin" }, timeout: 40_000, encoding: "utf8" });
  console.log(`## ${name}: exit ${status} ${signal ?? ""}\n${(stdout + stderr).slice(0, 800)}`);
}
const { stdout } = spawnSync("/usr/bin/log", ["show", "--last", "4m", "--style", "compact", "--predicate", 'eventMessage CONTAINS "deny(" AND eventMessage CONTAINS "soffice"'], { encoding: "utf8", maxBuffer: 50_000_000 });
const refused = stdout.split("\n").map((line) => /deny\(\d+\) (.*)/.exec(line)?.[1]).filter((line) => line !== undefined);
console.log(`## Refused\n${[...new Set(refused)].slice(0, 80).join("\n")}`);
