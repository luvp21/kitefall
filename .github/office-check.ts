// Temporary: finds the one permission LibreOffice needs for real documents.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { writeRules } from "../agent/src/jail-mac.ts";

const folder = (name: string) => realpathSync(mkdtempSync(`/private/tmp/${name}`));
const source = folder("src-");
writeFileSync(join(source, "make.py"), 'from docx import Document\nimport pandas as pd\nd = Document(); d.add_paragraph("नमस्ते Kitefall"); d.save("a.docx")\nd = Document(); d.add_paragraph("Hello"); d.save("b.docx")\npd.DataFrame({"a": [1, 2]}).to_excel("c.xlsx")\n');
console.log(spawnSync(`${homedir()}/.kitefall/toolbox/bin/python3`, ["make.py"], { cwd: source, encoding: "utf8" }).stderr);

const service = (name: string) => `(allow mach-lookup (global-name "${name}"))`;
const NAMES = ["com.apple.windowserver.active", "com.apple.CARenderServer", "com.apple.coreservices.launchservicesd", "com.apple.lsd.mapdb", "com.apple.cfprefsd.daemon", "com.apple.cfprefsd.agent",
  "com.apple.distributed_notifications@Uv3", "com.apple.system.notification_center", "com.apple.system.logger", "com.apple.logd", "com.apple.CoreServices.coreservicesd", "com.apple.SecurityServer"];

function convert(file: string, extra: string): Promise<string> {
  const [work, temporary] = [folder("ow-"), folder("ot-")];
  copyFileSync(join(source, file), join(work, file));
  return new Promise((done) => {
    const child = spawn("/usr/bin/sandbox-exec", ["-p", `${writeRules(work, temporary, [])}\n${extra}`, "/Applications/LibreOffice.app/Contents/MacOS/soffice", `-env:UserInstallation=file://${temporary}/office`, "--headless", "--convert-to", "pdf", "--outdir", work, join(work, file)],
      { cwd: work, env: { HOME: temporary, TMPDIR: temporary, OSL_SOCKET_PATH: temporary, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" }, timeout: 40_000 });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code, signal) => done(`${existsSync(join(work, file.replace(/\w+$/, "pdf"))) ? "PDF " : "none"} exit ${code} ${signal ?? ""} ${output.split("\n").filter((line) => line && !/Fontconfig|^convert/.test(line)).join(" | ").slice(0, 300)}`));
  });
}
const jobs: [string, string, string][] = [
  ...["a.docx", "b.docx", "c.xlsx"].flatMap((file) => [1, 2, 3].map((n): [string, string, string] => [`nothing extra, try ${n}`, file, ""])),
  ...["a.docx", "c.xlsx"].flatMap((file) => [["all services", NAMES.map(service).join("")], ...NAMES.map((name) => [name, service(name)])].map(([label, extra]): [string, string, string] => [label, file, extra])),
];
const next = jobs.entries();
await Promise.all([1, 2, 3].map(async () => { for (const [, [label, file, extra]] of next) console.log(`## ${file} · ${label}: ${await convert(file, extra)}`); }));
