import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { openCentral, readServer } from "../../agent/src/central.ts";
import { openTelegram } from "../../agent/src/telegram.ts";
import { SECRET, TOKEN, pause, pretendTelegram, startServer, until } from "./help.ts";

const [ANU, RAVI] = [81, 82];
const place = async (t: TestContext) => { const folder = await mkdtemp(join(tmpdir(), "kitefall-laptop-")); t.after(() => rm(folder, { recursive: true, force: true })); return folder; };
/** The laptop's own code, and what it prints. */
async function openLaptop(t: TestContext, url: string, folder: string, options = {}) {
  const central = openCentral(url, join(folder, "server.json"), options);
  const line = await openTelegram(central, join(folder, "telegram.json"));
  t.after(() => line.stop());
  return line;
}
const lines: string[] = [];
console.log = (text: string) => { lines.push(String(text)); };
const linkOf = (from: number) => /start=([\w-]+)/.exec(lines.slice(from).join("\n"))?.[1];

test("two people, each with a laptop: connecting, a job, a picture and a file, with nothing mixed up", async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const folders = [await place(t), await place(t)];
  const both = [];
  for (const [index, person] of [ANU, RAVI].entries()) {
    const from = lines.length;
    const line = await openLaptop(t, server.url, folders[index]);
    const first = line.poll();
    await until(() => linkOf(from));
    server.desk.take([server.wrote(person, { text: `/start ${linkOf(from)}` })]);
    assert.deepEqual(await first, []);
    await until(() => server.said(person).some((text) => /connected to your laptop/.test(text)));
    both.push(line);
  }
  const [anu, ravi] = both;
  const news = Promise.all([anu.poll(), ravi.poll()]);
  await pause(30);
  server.desk.take([server.wrote(ANU, { photo: [{ file_id: "bill" }], caption: "Pay this" }), server.wrote(RAVI, { text: "Find a train" })]);
  const [[mine], [theirs]] = await news;
  assert.deepEqual([mine.text, theirs.text], ["Pay this", "Find a train"]);
  assert.equal(String((await mine.files())[0].data), "bytes of photos/bill.jpg");
  await anu.sendDocument!("Bill.pdf", Buffer.from("pdf"));
  await anu.send("Paid", { file: { data: Buffer.from("jpg"), type: "image/jpeg" }, choices: { about: "q", list: [{ label: "Yes", say: "yes" }] } });
  const files = server.calls.filter(({ method }) => /Document|Photo/.test(method));
  assert.deepEqual(files.map(({ chat }) => chat), [ANU, ANU]);
  assert.equal(files[0].body.document.name, "Bill.pdf");
  const page = await anu.board!.post({ text: "Menu", rows: [[{ label: "Jobs", say: "jobs" }]] });
  await anu.board!.change(page!, { text: "Jobs", rows: [] });
  await anu.board!.changePicture(page!, Buffer.from("jpg"), { text: "Now", rows: [] });
  assert.equal((await stat(join(folders[0], "server.json"))).mode & 0o777, 0o600);
});

test("a job that was not dealt with comes back after a restart, and one that was doesn't", async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const folder = await place(t);
  const from = lines.length;
  const line = await openLaptop(t, server.url, folder);
  const first = line.poll();
  await until(() => linkOf(from));
  server.desk.take([server.wrote(ANU, { text: `/start ${linkOf(from)}` })]);
  await first;
  server.desk.take([server.wrote(ANU, { text: "one" }), server.wrote(ANU, { text: "two" }), server.wrote(ANU, { text: "three" })]);
  const [one, , three] = await line.poll();
  await three.settled!();
  await one.settled!();
  const again = await openLaptop(t, server.url, folder);
  assert.deepEqual((await again.poll()).map(({ text }) => text), ["two", "three"], "everything from the first one that is open");
  assert.ok(JSON.parse(await readFile(join(folder, "telegram.json"), "utf8")).next > 0);
});

test("after a sleep it asks again at once, instead of waiting on a dead connection", async (t) => {
  const server = await startServer({ quietMs: 60 });
  t.after(server.stop);
  const folder = await place(t);
  let jump = 0;
  const from = lines.length;
  const line = await openLaptop(t, server.url, folder, { now: () => Date.now() + jump, looksEveryMs: 20, helloEveryMs: 30 });
  const first = line.poll();
  await until(() => linkOf(from));
  server.desk.take([server.wrote(ANU, { text: `/start ${linkOf(from)}` })]);
  await first;
  const held = line.poll();
  await pause(150);
  assert.equal(server.presence.isHere(server.store.byPerson(ANU)!.id), true, "it says hello while it waits");
  const slept = Date.now();
  jump = 60 * 60_000;
  assert.deepEqual(await held, []);
  assert.ok(Date.now() - slept < 500);
});

test("a laptop the server has forgotten, or whose phone was disconnected, shows a new link", async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const folder = await place(t);
  const connect = async (work: Promise<unknown>, from: number) => { await until(() => linkOf(from)); server.desk.take([server.wrote(ANU, { text: `/start ${linkOf(from)}` })]); await work; };
  const line = await openLaptop(t, server.url, folder);
  let from = lines.length;
  await connect(line.poll(), from);
  server.desk.take([server.wrote(ANU, { text: "/disconnect" })]);
  await assert.rejects(line.poll(), /not connected to a phone/);
  from = lines.length;
  await connect(line.poll(), from);
  // Another laptop takes this phone, so the first one's key is gone.
  await server.laptopOf(ANU);
  await assert.rejects(line.poll(), /not connected to a phone/);
  from = lines.length;
  await connect(line.poll(), from);
  server.desk.take([server.wrote(ANU, { text: "Back again" })]);
  assert.deepEqual((await line.poll()).map(({ text }) => text), ["Back again"]);
});

test("the address has to be a safe one", () => {
  assert.equal(readServer(" https://kite.example/ "), "https://kite.example");
  assert.equal(readServer("http://127.0.0.1:3010"), "http://127.0.0.1:3010");
  for (const wrong of ["http://kite.example", "kite.example", "", "ftp://127.0.0.1"]) assert.throws(() => readServer(wrong), /https/);
});

test("the real program keeps a message through a crash and a restart", async (t) => {
  const outside = await pretendTelegram();
  t.after(outside.stop);
  const folder = await place(t);
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const url = `http://127.0.0.1:${port}`;
  const run = async () => {
    const program = spawn(process.execPath, [join(import.meta.dirname, "../src/main.ts")], { stdio: ["ignore", "ignore", "pipe"], env: { PATH: process.env.PATH, TELEGRAM_BOT_TOKEN: TOKEN, KITEFALL_SECRET: SECRET, KITEFALL_DATABASE: join(folder, "k.db"), PORT: String(port), TELEGRAM_API: outside.api } });
    let isUp = false;
    for (let tries = 0; tries < 100 && !isUp; tries++) { isUp = await fetch(`${url}/health`).then(({ ok }) => ok, () => false); if (!isUp) await pause(50); }
    assert.ok(isUp);
    return { program, end: (signal: NodeJS.Signals) => new Promise((done) => { program.once("exit", done); program.kill(signal); }) };
  };
  const first = await run();
  const line = await openLaptop(t, url, folder);
  const from = lines.length;
  const paired = line.poll();
  await until(() => linkOf(from));
  outside.inbox.push(outside.wrote(ANU, { text: `/start ${linkOf(from)}` }));
  await paired;
  line.stop();
  outside.inbox.push(outside.wrote(ANU, { text: "Pay the electricity bill" }));
  await pause(300);
  await first.end("SIGKILL");
  const second = await run();
  assert.deepEqual((await (await openLaptop(t, url, folder)).poll()).map(({ text }) => text), ["Pay the electricity bill"]);
  assert.equal((await stat(join(folder, "k.db"))).mode & 0o777, 0o600);
  const stopped = Date.now();
  assert.equal(await second.end("SIGTERM"), 0);
  assert.ok(Date.now() - stopped < 2000, "it stops quickly for an update");
});
