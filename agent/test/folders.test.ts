import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createFolders, isBareNote } from "../src/folders.ts";
import { deletesFiles } from "../src/gate.ts";
import { canSandbox, run } from "../src/sandbox.ts";
import { isMac } from "../src/system.ts";

let home: string;
let work: string;
let skip = false;
before(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), "kitefall-folders-")));
  work = join(home, "Kitefall");
  await Promise.all(["Kitefall", "Desktop", "Documents/College Work/.git", "Documents/College Work/app", "Documents/node_modules/x", "Pictures/Trip", "Videos/Trip", ".ssh", "snap/firefox"].map((path) => mkdir(join(home, path), { recursive: true })));
  await Promise.all([["Documents/College Work/marks.csv", "Ravi,40"], ["Documents/College Work/.env", "SECRET=1"], ["Documents/College Work/app/server.pem", "SECRET"], ["Documents/College Work/.git/config", "SECRET"], [".ssh/id_ed25519", "SECRET"]].map(([path, content]) => writeFile(join(home, path), content)));
  await symlink(join(home, ".ssh"), join(home, "Documents/College Work/keys"));
  await symlink(join(home, ".ssh"), join(home, "Documents/shortcut"));
  skip = !await canSandbox(work);
});
after(() => rm(home, { recursive: true }));

/** Where a command finds a folder that was opened: under a short name on Ubuntu, and in its own place on a Mac. */
const inside = (path: string) => isMac ? join(home, path) : `/folders/${path.split("/").at(-1)}`;

function setUp(answer: string | null = null) {
  const asked: string[] = [];
  const folders = createFolders({ home, folder: work, ask: async (what) => { asked.push(what); return answer; } });
  return { asked, folders, command: async (line: string, isReadOnly = false) => run(work, line, { shared: await folders.shared(), isReadOnly }) };
}

test("nothing outside the work folder is there until the user says yes", async (t) => {
  if (skip) return t.skip();
  const { folders, asked, command } = setUp("The user said NO.");
  assert.equal(await folders.open("Documents/College Work", false), "The user said NO.");
  assert.deepEqual([asked, folders.list()], [["Read files in Documents/College Work"], []]);
  assert.notEqual((await command(`ls "${inside("Documents/College Work")}"`)).code, 0);
});

test("after a yes a command can read the folder, but not its keys, and can't change it", async (t) => {
  if (skip) return t.skip();
  const { folders, command } = setUp();
  assert.ok((await folders.open("~/Documents/College Work", false)).includes(`at ${inside("Documents/College Work")}. It can only be read`));
  assert.match((await command(`cat "${inside("Documents/College Work")}/marks.csv"`)).output, /Ravi,40/);
  const { output } = await command(`cd "${inside("Documents/College Work")}"; cat .env app/server.pem .git/config keys/id_ed25519; ls -A .git; cat ../.ssh/id_ed25519 ../../.ssh/id_ed25519`);
  assert.doesNotMatch(output, /SECRET/);
  assert.notEqual((await command(`echo x > "${inside("Documents/College Work")}/new.txt"`)).code, 0);
});

test("a yes to changes lets it write there, but the checker still can't", async (t) => {
  if (skip) return t.skip();
  const { folders, asked, command } = setUp();
  await folders.open("desktop", true);
  assert.deepEqual(asked, ["Read and change files in Desktop"]);
  assert.equal((await command(`echo done > "${inside("Desktop")}/note.txt"`)).code, 0);
  assert.equal(await readFile(join(home, "Desktop/note.txt"), "utf8"), "done\n");
  assert.notEqual((await command(`echo again > "${inside("Desktop")}/note.txt"`, true)).code, 0);
});

test("a yes to reading is not a yes to changes, and an open folder isn't asked about again", async () => {
  const { folders, asked } = setUp();
  await folders.open("Documents", false);
  assert.match(await folders.open("Documents/College Work", false), /open already, at .*College Work/);
  await folders.open("Documents/College Work", true);
  assert.deepEqual(asked, ["Read files in Documents", "Read and change files in Documents/College Work"]);
});

test("places with passwords, the whole home folder and the rest of the laptop stay shut", async () => {
  const { folders, asked } = setUp();
  for (const [path, why] of [[".ssh", /stays shut/], ["~", /whole home folder/], ["/", /Only folders/], ["/etc", /Only folders/], ["Documents/shortcut", /stays shut/], ["snap/firefox", /stays shut/], ["../..", /Only folders/], ["Kitefall", /your work folder/], ["", /which folder/]] as const) assert.match(await folders.open(path, false), why, path);
  assert.deepEqual([asked, folders.list()], [[], []]);
  const own = createFolders({ home: join(import.meta.dirname, "../../.."), folder: work, ask: async () => null });
  assert.match(await own.open(join(import.meta.dirname, ".."), true), /own program/);
});

test("a folder is found by its name alone, and never guessed between two", async () => {
  const { folders, asked } = setUp();
  await folders.open("college-work", false);
  assert.deepEqual(asked, ["Read files in Documents/College Work"]);
  assert.match(await folders.open("trip", false), /more than one: (Pictures|Videos)\/Trip, (Pictures|Videos)\/Trip/);
  assert.match(await folders.open("Taxes", false), /no folder with that name/);
  assert.equal((await stat(join(home, ".ssh/id_ed25519"))).isFile(), true);
});

test("a bare note is no reason to look around in folders, but one about files is", () => {
  for (const said of ["bijli bill", "happy bday rohit tomorrow", "assignment sub friday dbms"]) assert.equal(isBareNote(said), true, said);
  for (const said of ["clean my downloads", "photos sort karo", "मेरी फोटो भेज दो", "Write an email to my landlord that the kitchen tap is leaking"]) assert.equal(isBareNote(said), false, said);
});

test("deleting through Python or Node is noticed too", () => {
  for (const line of ["python3 -c 'from pathlib import Path; Path(\"a\").unlink()'", "node -e 'fs.promises.rm(\"a\")'", "python3 -c 'import os; os.removedirs(\"a\")'"]) assert.equal(deletesFiles(line), true, line);
  assert.equal(deletesFiles("python3 -c 'form(1); print(alarm(2))'"), false);
});
