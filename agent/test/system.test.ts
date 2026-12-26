import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { writeRules } from "../src/jail-mac.ts";
import { watchMachine } from "../src/machine.ts";
import { canPreview, makePreview } from "../src/preview.ts";
import { idleMs } from "../src/room.ts";
import { insideWork, run, workPath, writeFile } from "../src/sandbox.ts";
import { isMac, readIdle, readVmStat } from "../src/system.ts";

let folder: string;
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-system-")); });
after(() => rm(folder, { recursive: true }));

test("reads how long the laptop was quiet on both systems", () => {
  assert.equal(readIdle("(uint64 4210,)"), 4210);
  assert.equal(readIdle('  | "HIDIdleTime" = 4210000000\n'), 4210);
  assert.equal(readIdle("something else"), null);
});

test("adds up a Mac's memory in use", () => {
  const output = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:    100.\nPages wired down:   10.\nAnonymous pages:   20.\nPages occupied by compressor:  5.\n";
  assert.equal(readVmStat(output), 35 * 16384);
});

test("writes a folder's name into the Mac rules without letting it add rules", () => {
  const rules = writeRules('/Users/a/My "work") (allow default', "/private/tmp/x", []);
  assert.ok(rules.includes(String.raw`(subpath "/Users/a/My \"work\") (allow default")`));
  assert.ok(!rules.includes('(subpath "/Users")'));
});

test("a folder the user opened on a Mac is readable, and only changeable if they said so", () => {
  const rules = writeRules("/Users/a/Kitefall", "/private/tmp/x", [], false, [{ path: "/Users/a/Documents", at: "/Users/a/Documents", canChange: false }, { path: "/Users/a/Desktop", at: "/Users/a/Desktop", canChange: true }]);
  const writes = rules.split("\n").filter((rule) => rule.startsWith("(allow file-write* "));
  assert.ok(writes.some((rule) => rule.includes('(subpath "/Users/a/Desktop")')));
  assert.ok(!writes.some((rule) => rule.includes("Documents")));
  assert.ok(rules.indexOf("(deny file-read* file-write*") > rules.indexOf(writes[0]), "hidden files are covered up after the folder is let in");
  assert.ok(rules.lastIndexOf('(subpath "/Users/a/Kitefall")') > rules.lastIndexOf("(deny file-read* file-write*"), "the work folder is never covered up");
});

test("measures this laptop", async () => {
  const { memoryGb, totalGb } = await watchMachine()();
  assert.ok(memoryGb > 0 && memoryGb <= totalGb + 1, `${memoryGb} of ${totalGb}`);
  assert.ok(await idleMs() >= 0);
});

test("a command finds the work folder where it is told to look", async () => {
  assert.equal((await writeFile(folder, `${workPath(folder)}/a.txt`, "one")).code, 0);
  assert.equal((await run(folder, 'cat "$1"', { args: [insideWork(folder, "a.txt")] })).output, "one");
  assert.throws(() => insideWork(folder, "../a.txt"), /work folder/);
});

test("temporary files work and are gone afterwards", async () => {
  const { output } = await run(folder, 'd="${TMPDIR:-/tmp}" && echo x > "$d/kitefall-left" && cat "$d/kitefall-left"');
  assert.equal(output, "x\n");
  assert.notEqual((await run(folder, 'cat "${TMPDIR:-/tmp}/kitefall-left"')).code, 0);
});

test("ends everything a command started", async () => {
  await run(folder, "(sleep 2; echo late > late.txt) & sleep 20", { timeLimitMs: 400 });
  await new Promise((done) => setTimeout(done, 2500));
  await assert.rejects(readFile(join(folder, "late.txt")), { code: "ENOENT" });
});

test("a Mac command can't reach the keychain, the clipboard, other apps or the internet", { skip: !isMac }, async () => {
  const banned = ["security list-keychains && security dump-keychain", "pbpaste | grep .", "osascript -e 'tell application \"Finder\" to get name of home'", "open -a Calculator",
    "launchctl print gui/$(id -u)", "curl -sS -m 5 https://example.com", "curl -sS -m 5 http://127.0.0.1:4747", `ls ${homedir()}`, `ls ${homedir()}/Library`, "ls /Users", "ls /Volumes", "ls /private/tmp", `ls ${tmpdir()}`];
  for (const command of banned) {
    const { code, output } = await run(folder, `${command}`, { timeLimitMs: 15_000 });
    assert.notEqual(code, 0, `${command} worked: ${output.slice(0, 200)}`);
  }
});

test("a Mac command can't start anything outside the sandbox", { skip: !isMac }, async () => {
  const escaped = join(homedir(), `kitefall-escaped-${process.pid}`);
  const submit = (tool: string, label: string) => `${tool} submit -l ${label} -- /usr/bin/touch ${escaped}`;
  try {
    await run(folder, submit("launchctl", "kitefall.test.a"));
    // A copy has another path, so only the sandbox itself can stop it.
    await run(folder, `cp /bin/launchctl ./copied && ${submit("./copied", "kitefall.test.b")}`);
    await run(folder, `cp /usr/bin/open ./opener && ./opener -a Calculator`);
    await new Promise((done) => setTimeout(done, 3000));
    await assert.rejects(readFile(escaped), { code: "ENOENT" });
    assert.equal(spawnSync("/usr/bin/pgrep", ["-x", "Calculator"]).status, 1, "Calculator was opened");
  } finally {
    for (const label of ["kitefall.test.a", "kitefall.test.b"]) spawnSync("/bin/launchctl", ["remove", label]);
    await rm(escaped, { force: true });
  }
});

const hasTools = process.env.KITEFALL_TEST_TOOLS === "1";
test("makes documents and shows them", { skip: !hasTools }, async () => {
  const make = `python3 - <<'PY'
import pandas as pd, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from docx import Document
frame = pd.DataFrame({"a": [1, 2, 3]})
frame.plot(); plt.savefig("chart.png")
doc = Document(); doc.add_paragraph("नमस्ते Kitefall"); doc.save("letter.docx")
frame.to_excel("sheet.xlsx")
PY
markitdown letter.docx`;
  const { code, output } = await run(folder, make);
  assert.equal(code, 0, output);
  assert.match(output, /नमस्ते Kitefall/);
  for (const name of ["chart.png", "letter.docx", "sheet.xlsx"]) {
    assert.ok(canPreview(name));
    const pages = await makePreview(folder, name);
    assert.ok(pages.length > 0 && pages[0].length > 1000, name);
  }
});
