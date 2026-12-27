import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink, writeFile as hostWrite } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { readSeconds } from "../src/busy.ts";
import { type StillRunning, canSandbox, describeRunning, run, writeFile } from "../src/sandbox.ts";

let folder: string;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kitefall-test-"));
  // Without this, "it can't reach that" would also pass when nothing runs at all.
  assert.ok(await canSandbox(folder), "The sandbox can't start here. See “Allow the sandbox” in the README.");
});
after(() => rm(folder, { recursive: true }));

test("works on files in the folder", async () => {
  await writeFile(folder, "notes/a b.txt", "नमस्ते $HOME `x`");
  assert.equal(await readFile(join(folder, "notes/a b.txt"), "utf8"), "नमस्ते $HOME `x`");
  assert.deepEqual(await run(folder, "echo 1,2 | awk -F, '{print $1+$2}'; node -p 1+1; python3 -c 'print(5)'"), { code: 0, output: "3\n2\n5\n", timedOut: false });
});

test("cannot see the home folder, the keys or the internet", async () => {
  assert.notEqual((await run(folder, `ls ${homedir()}`)).code, 0);
  assert.ok(!(await run(folder, "env")).output.includes("API_KEY"));
  assert.notEqual((await run(folder, "python3 -c \"import socket; socket.create_connection(('1.1.1.1', 443), 3)\"")).code, 0);
  assert.notEqual((await run(folder, "touch /usr/x")).code, 0);
});

test("cannot write outside the folder, even through a link", async () => {
  const secret = join(tmpdir(), `kitefall-outside-${process.pid}.txt`);
  await hostWrite(secret, "safe");
  await symlink(secret, join(folder, "link.txt"));
  await writeFile(folder, "link.txt", "changed");
  assert.equal(await readFile(secret, "utf8"), "safe");
  await rm(secret);
  await assert.rejects(writeFile(folder, "../../etc/x", "no"), /work folder/);
});

test("stops commands that run too long or are cancelled", async () => {
  assert.equal((await run(folder, "sleep 20", { timeLimitMs: 300 })).timedOut, true);
  const cancel = new AbortController();
  const started = Date.now();
  setTimeout(() => cancel.abort(), 200);
  await run(folder, "sleep 20", { signal: cancel.signal });
  assert.ok(Date.now() - started < 5000);
});

test("a command that is worth it gets more time, and one that isn't is stopped", async () => {
  const looks: StillRunning[] = [];
  const work = "python3 -c \"import time; end = time.time() + 2.6\nwhile time.time() < end: pass\nprint('ready')\"";
  const done = await run(folder, work, { timeLimitMs: 1200, moreTime: async (now) => { looks.push(now); return true; } });
  assert.deepEqual([done.code, done.output, done.timedOut], [0, "ready\n", false]);
  assert.equal(looks.length, 2);
  assert.equal(describeRunning(looks[1]).processor, "busy nearly all the time");
  const idle: StillRunning[] = [];
  const stopped = await run(folder, "echo Password:; sleep 30", { timeLimitMs: 1000, moreTime: async (now) => { idle.push(now); return idle.length < 2; } });
  assert.deepEqual([stopped.timedOut, stopped.output, idle.length], [true, "Password:\n", 2]);
  const { processor, last_output } = describeRunning(idle[1]);
  assert.deepEqual([processor, last_output], ["doing nothing", "Password:"]);
});

test("a command is stopped if nobody can tell whether it is worth it, and one that ends meanwhile is simply done", async () => {
  assert.equal((await run(folder, "sleep 30", { timeLimitMs: 300, moreTime: async () => { throw new Error("no connection"); } })).timedOut, true);
  const late = await run(folder, "sleep 0.6; echo done", { timeLimitMs: 300, moreTime: () => new Promise((answer) => setTimeout(() => answer(false), 1500)) });
  assert.deepEqual([late.timedOut, late.output], [false, "done\n"]);
});

test("reads the times that ps writes on Ubuntu and on a Mac", () => {
  assert.deepEqual(["00:01:20", "1:20.50", "2-01:00:00"].map(readSeconds), [80, 80.5, 176_400]);
});
