import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { canSandbox } from "../src/sandbox.ts";
import { createWebFiles, isFileType, isWebFile, nameFrom } from "../src/web-file.ts";

const skip = !await canSandbox(tmpdir()) && "the sandbox is not allowed here";
let server: Server;
let base = "";
let folder = "";
let files: ReturnType<typeof createWebFiles>;
/** A real PDF with the given words on its only page. */
const pdf = (words: string) => {
  const drawn = `BT /F1 12 Tf 40 700 Td (${words}) Tj ET`;
  const parts = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  return Buffer.from(`%PDF-1.4\n${parts.map((part, index) => `${index + 1} 0 obj\n${part}\nendobj\n`).join("")}trailer << /Root 1 0 R /Size 6 >>\n%%EOF`);
};

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kitefall-web-file-"));
  server = createServer((request, response) => {
    const send = (type: string, body: Buffer | string, more = {}) => response.writeHead(200, { "Content-Type": type, ...more }).end(body);
    if (request.url === "/syllabus.pdf") return send("application/pdf", pdf("Unit 1. Introduction to compilers and the structure of a compiler"));
    if (request.url === "/get?id=7") return send("application/octet-stream", pdf("Question paper"), { "Content-Disposition": "attachment; filename=\"Question paper 2025.pdf\"" });
    if (request.url === "/scan.pdf") return send("application/pdf", pdf(""));
    if (request.url === "/marks.csv") return send("text/csv", "name,maths\nRavi,40");
    if (request.url === "/signin.pdf") return send("text/html", "<h1>Please sign in</h1>");
    if (request.url === "/fake.pdf") return send("application/pdf", "<h1>no</h1>");
    if (request.url === "/run.sh") return send("application/x-sh", "echo hi");
    if (request.url === "/home.pdf") return response.writeHead(302, { Location: "http://192.168.1.1/admin.pdf" }).end();
    if (request.url === "/moved.pdf") return response.writeHead(302, { Location: "/syllabus.pdf" }).end();
    if (request.url === "/huge.pdf") return response.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": 90_000_000 }).end("%PDF-");
    return response.writeHead(404).end();
  }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  base = `http://${host}`;
  files = createWebFiles({ folder, allowedLocal: [host] });
});
after(async () => { server.closeAllConnections(); server.close(); await rm(folder, { recursive: true, force: true }); });

test("the text of a PDF on the web can be read, also where it has moved to", { skip }, async () => {
  assert.match(await files.read(`${base}/syllabus.pdf`), /## syllabus\.pdf\n.*\nUnit 1\. Introduction to compilers/);
  assert.match(await files.read(`${base}/moved.pdf`), /structure of a compiler/);
  assert.match(await files.read(`${base}/marks.csv`), /Ravi,40/);
  assert.match(await files.read(`${base}/scan.pdf`), /A scan of 1 page/);
});

test("a file is kept under the name the website gives it", { skip }, async () => {
  assert.equal(await files.keep(`${base}/get?id=7`), "Downloaded/Question paper 2025.pdf");
  assert.equal(await files.keep(`${base}/get?id=7`), "Downloaded/Question paper 2025.pdf", "the same file again is not kept twice");
  assert.match(spawnSync("file", [join(folder, "Downloaded/Question paper 2025.pdf")], { encoding: "utf8" }).stdout, /PDF/);
  assert.equal((await readFile(join(folder, "Downloaded/Question paper 2025.pdf"))).subarray(0, 5).toString(), "%PDF-");
});

test("nothing at home, no web page, no program and nothing huge is fetched", async () => {
  for (const [path, why] of [["/home.pdf", /public websites/], ["/signin.pdf", /web page and not a file/], ["/fake.pdf", /isn't really a PDF/], ["/run.sh", /Only PDFs/], ["/huge.pdf", /larger than 25 MB/], ["/none.pdf", /answered with 404/]] as const) {
    await assert.rejects(files.keep(`${base}${path}`), why, path);
    assert.match(await files.read(`${base}${path}`), /could not be read/);
  }
  await assert.rejects(files.keep("http://127.0.0.1:1/a.pdf"), /public websites/);
  await assert.rejects(createWebFiles({ folder, allowedLocal: [] }).keep("http://localhost/a.pdf"), /public websites/);
});

test("knows a file by its address or its type, and names it by what it is", () => {
  assert.deepEqual(["https://a.in/x.PDF?dl=1", "https://a.in/x", "https://a.in/pdf", "nonsense"].map(isWebFile), [true, false, false, false]);
  assert.deepEqual(["application/pdf; charset=binary", "text/html", null].map(isFileType), [true, false, false]);
  assert.equal(nameFrom(new URL("https://a.in/view.php?id=3"), null, "application/pdf"), "view.pdf");
  assert.equal(nameFrom(new URL("https://a.in/%E0%A4%AC%E0%A4%BF%E0%A4%B2.pdf"), null, "application/pdf"), "बिल.pdf");
  assert.equal(nameFrom(new URL("https://a.in/x"), "attachment; filename*=UTF-8''Unit%201.pdf", "application/octet-stream"), "Unit 1.pdf");
});
