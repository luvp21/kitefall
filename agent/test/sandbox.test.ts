import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink, writeFile as hostWrite } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { canSandbox, run, writeFile } from "../src/sandbox.ts";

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
