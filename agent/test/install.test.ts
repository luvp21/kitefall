import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, mkdtemp, readFile, readlink, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { isMac } from "../src/system.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const PLAIN = ["awk", "basename", "cat", "chmod", "cp", "cut", "dirname", "env", "grep", "gzip", "ln", "mkdir", "mktemp", "mv", "readlink", "rm", "sha256sum", "tail", "tar", "sh"];
const made: string[] = [];
after(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))));

type Laptop = { system?: "Linux" | "Darwin"; programs?: string[]; packages?: string[]; isDamaged?: boolean };
/** A laptop with only the plainest programs. Whatever would change it for real is written down instead. */
async function newLaptop({ system = "Linux", programs = [], packages = [], isDamaged = false }: Laptop = {}) {
  const place = await mkdtemp(join(tmpdir(), "kitefall-install-"));
  made.push(place);
  const [bin, home, app, did] = [join(place, "bin"), join(place, "home"), join(place, "my app"), join(place, "did")];
  await Promise.all([bin, home, join(app, "agent/sandbox")].map((folder) => mkdir(folder, { recursive: true })));
  for (const file of ["install.sh", "kitefall", ".env.example"]) { await copyFile(join(ROOT, file), join(app, file)); }
  await writeFile(join(app, "agent/sandbox/setup.sh"), `echo tools >> "${did}"\n`);
  await writeFile(did, "");
  for (const name of PLAIN) await symlink(execFileSync("/bin/sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim(), join(bin, name));

  const program = async (name: string, script: string) => { await writeFile(join(bin, name), `#!/bin/sh\n${script}\n`); await chmod(join(bin, name), 0o755); };
  const notes = (name: string) => `echo "${name} $*" >> "${did}"`;
  await mkdir(join(place, "node/bin"), { recursive: true });
  await writeFile(join(place, "node/bin/node"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const archive = join(place, "node.tar.gz");
  execFileSync("tar", ["-czf", archive, "-C", place, "node"]);
  const sum = isDamaged ? "0".repeat(64) : createHash("sha256").update(await readFile(archive)).digest("hex");
  await writeFile(join(place, "sums"), ["linux-x64", "darwin-x64"].map((kind) => `${sum}  node-v24.24.0-${kind}.tar.gz\n`).join(""));

  await program("uname", `[ "$1" = -m ] && echo x86_64 || echo ${system}`);
  await program("id", "echo 1000");
  await program("dpkg", `case " ${packages.join(" ")} " in *" $2 "*) echo "Status: install ok installed" ;; *) exit 1 ;; esac`);
  // The sandbox works once the rule is on.
  await program("bwrap", `grep -q apparmor_parser "${did}"`);
  await program("sudo", `[ "$1" = -v ] || ${notes("sudo")}`);
  await program("curl", `${notes("curl")}\nfor last; do :; done\ncase "$2" in *SHASUMS*) cp "${place}/sums" "$last" ;; *node-v24*) cp "${archive}" "$last" ;; *) echo deb > "$last" ;; esac`);
  await program("npm", notes("npm"));
  if (system === "Linux") await program("apt-get", "exit 1");
  for (const name of programs) await program(name, notes(name));

  const install = (input: string, ...options: string[]) => spawnSync("/bin/bash", [join(app, "install.sh"), ...options], { input, encoding: "utf8", env: { PATH: bin, HOME: home, TMPDIR: place } });
  return { app, home, install, did: async () => (await readFile(did, "utf8")).trim().split("\n").filter(Boolean) };
}
const ALL = ["bubblewrap", "curl", "ca-certificates", "xz-utils", "alsa-utils", "apparmor", "apparmor-profiles", "python3-venv", "poppler-utils", "ffmpeg", "libreoffice-writer", "libreoffice-calc", "libreoffice-impress"];

test("a new Ubuntu gets everything, in the right order, and the key stays private", { skip: isMac && "needs the rule that Ubuntu ships" }, async () => {
  const { app, home, install, did } = await newLaptop();
  const { status, stdout, stderr } = install("y\ny\nsk_test-123\ny\n");
  assert.equal(status, 0, stderr);
  const done = await did();
  assert.equal(done[1], `sudo env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y ${ALL.join(" ")}`);
  const order = ["chrome.deb", "SHASUMS256", "apparmor_parser -r", "studio ci", "agent ci", "run build", "tools"].map((part) => done.findIndex((line) => line.includes(part)));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order.every((place) => place >= 0), done.join("\n"));
  const env = await readFile(join(app, ".env"), "utf8");
  assert.match(env, /^SARVAM_API_KEY=sk_test-123$/m);
  assert.match(env, /^TELEGRAM_BOT_TOKEN=$/m);
  assert.equal((await stat(join(app, ".env"))).mode & 0o777, 0o600);
  assert.doesNotMatch(stdout + stderr + await readFile(join(home, ".kitefall/install.log"), "utf8"), /sk_test/);
  assert.equal(await readlink(join(home, ".local/bin/kitefall")), join(app, "kitefall"));
  assert.match(await readFile(join(home, ".config/autostart/kitefall.desktop"), "utf8"), /^Exec=env "PATH=.*" ".*my app\/kitefall" quietly$/m);
});

test("saying no changes nothing", async () => {
  const { install, did } = await newLaptop();
  const { status, stderr } = install("y\nn\n");
  assert.equal(status, 1);
  assert.match(stderr, /Nothing was changed/);
  assert.deepEqual(await did(), []);
});

test("a second run leaves the system and the key alone", async () => {
  const { app, home, install, did } = await newLaptop({ packages: ALL, programs: ["google-chrome"] });
  install("y\ny\nfirst\nn\n");
  const before = (await did()).length;
  const { status, stdout } = install("y\ny\nn\n");
  assert.equal(status, 0);
  assert.deepEqual((await did()).slice(before).filter((line) => !line.startsWith("npm") && line !== "tools"), []);
  assert.doesNotMatch(stdout, /Paste it here/);
  await assert.rejects(stat(join(home, ".config/autostart/kitefall.desktop")), "it was turned down");
  assert.match(await readFile(join(app, ".env"), "utf8"), /^SARVAM_API_KEY=first$/m);
});

test("a damaged Node download is never used", async () => {
  const { home, install, did } = await newLaptop({ isDamaged: true });
  const { status, stderr } = install("", "--yes");
  assert.equal(status, 1);
  assert.match(stderr, /damaged/);
  await assert.rejects(stat(join(home, ".kitefall/node")));
  assert.ok(!(await did()).some((line) => line.startsWith("npm")));
});

test("the document tools can be left out, and the key can wait", async () => {
  const { app, install, did } = await newLaptop({ packages: ALL, programs: ["google-chrome"] });
  const { status, stdout } = install("", "--yes", "--no-documents");
  assert.equal(status, 0);
  assert.ok(!(await did()).includes("tools"));
  assert.match(stdout, /Add your Sarvam key first/);
  assert.match(await readFile(join(app, ".env"), "utf8"), /^SARVAM_API_KEY=$/m);
});

test("a Mac uses Homebrew and never asks for a password", async () => {
  const { home, install, did } = await newLaptop({ system: "Darwin", programs: ["brew"] });
  const { status, stderr } = install("", "--yes");
  assert.equal(status, 0, stderr);
  const done = await did();
  assert.equal(done[0], "brew install ffmpeg uv poppler");
  assert.ok(!done.some((line) => line.startsWith("sudo")));
  assert.match(await readFile(join(home, "Library/LaunchAgents/app.kitefall.start.plist"), "utf8"), /<string>quietly<\/string>/);
  const { status: withoutBrew, stderr: said } = (await newLaptop({ system: "Darwin" })).install("", "--yes");
  assert.equal(withoutBrew, 1);
  assert.match(said, /needs Homebrew first/);
});

test("the start command says what is missing instead of failing oddly", async () => {
  const { app, home } = await newLaptop();
  const start = () => spawnSync("/bin/bash", [join(app, "kitefall")], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } }).stderr;
  assert.match(start(), /isn't set up yet/);
  await mkdir(join(app, "agent/ui"));
  await copyFile(join(app, ".env.example"), join(app, ".env"));
  assert.match(start(), /Add your Sarvam key/);
});

test("a new key is only kept if Sarvam takes it, and is never shown", async () => {
  const { app, home } = await newLaptop();
  const settings = join(app, ".env");
  await writeFile(settings, "SARVAM_API_KEY=first\nTELEGRAM_BOT_TOKEN=mine\n", { mode: 0o600 });
  /** Stands in for Node, so nothing is asked of Sarvam. It answers with this status, and only if the key came unseen. */
  const change = async (key: string, status: string) => {
    const bin = join(home, ".kitefall/node/bin");
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, "node"), `#!/bin/sh\ncase "$*" in *"${key || "-"}"*) echo shown ;; esac\n[ "$(cat)" = "${key}" ] && echo ${status}\n`, { mode: 0o755 });
    const { stdout, stderr, status: code } = spawnSync("/bin/bash", [join(app, "kitefall"), "key"], { input: `${key}\n`, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } });
    if (key) assert.ok(!(stdout + stderr).includes(key));
    return { said: stdout + stderr, code, saved: await readFile(settings, "utf8") };
  };
  const before = await readFile(settings, "utf8");
  const refused = await change("sk_wrong", "403");
  assert.match(refused.said, /didn't accept that key, so nothing was changed/);
  assert.equal(refused.code, 1);
  assert.equal(refused.saved, before);
  assert.match((await change("sk_empty", "402")).said, /its account has no credits, so nothing was changed/);
  assert.match((await change("two words", "200")).said, /doesn't look like a key/);
  assert.equal((await change("", "200")).saved, before);
  const taken = await change("sk_second-1", "200");
  assert.equal(taken.code, 0, taken.said);
  assert.equal(taken.saved, "SARVAM_API_KEY=sk_second-1\nTELEGRAM_BOT_TOKEN=mine\n");
  assert.equal((await stat(settings)).mode & 0o777, 0o600);
  assert.match((await change("sk_third", "none")).said, /couldn't be asked about this key right now. It is saved all the same/);
});
