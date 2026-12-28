import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fillIn, pressIn, stageIn, stayIn } from "../extension/inpage.js";
import { type Chrome, openChrome, tile } from "../src/browser.ts";
import { needsYes } from "../src/gate.ts";
import { CHROME, isMac } from "../src/system.ts";

const PAGE = `<title>Trap</title><form method="post" action="/sent"><label>Email <input name="email" type="email" value="a@b.c"></label><input type="hidden" name="x"></form>
<button onclick="document.forms[0].submit()">Next page</button><label><input type="checkbox"> I agree</label><p hidden>secret</p>`;
const answers = (name: string, type = "radio") => `<ul>${["Yes", "No"].map((word) => `<li><label><input type="${type}" name="${name}" value="${word}"><span>${word}</span></label></li>`).join("")}</ul>`;
const QUESTIONS = `<title>Apply</title><form method="post" action="/sent"><label>Full name <input name="name"></label><ul>
<li><div>Are you from Pune? *</div>${answers("pune")}</li><li><div>Can you join now? *</div>${answers("join")}</li><li><div>Gender</div><select name="gender"><option>Select...<option>Woman<option>Man</select></li></ul>
<fieldset><legend>Which days?</legend>${answers("days", "checkbox")}</fieldset><label><input type="checkbox" name="agree"> I agree</label><div style="height:2600px"></div><button>Submit application</button></form>`;
/** Suggestions the way many old websites draw them: plain text in a box over the page, with nothing that says it can be pressed. */
const STATIONS = `<title>Trains</title><style>.wrap{position:relative;width:300px}#names{position:absolute;z-index:9;left:0;top:22px;margin:0;padding:0;background:#fff;width:300px}#names div{padding:4px}</style>
<div class="wrap"><input id="from" aria-label="From" oninput="names.innerHTML = this.value ? ['PUNE JN. - PUNE','PUNE RVLW PETH - RP'].map((name) => '<li><div>' + name + '</div></li>').join('') : ''"><ul id="names" onclick="from.value = event.target.innerText; this.innerHTML = ''"></ul></div>
<p>Trains run every day.</p><p>Ask at the station.</p>`;
/** Trains the way many booking websites draw them: classes and dates are plain boxes, and only a hand over them says that they can be pressed. */
const card = (train: string) => `<div class="card"><div><strong>${train}</strong><span>Runs every day</span></div><table><tr><td><div class="box" onclick="document.title = '${train} sleeper'"><strong>Sleeper (SL)</strong><span>Refresh</span></div></td><td><div class="box" onclick="document.title = '${train} 3A'"><strong>AC 3 Tier (3A)</strong><span>Refresh</span></div></td></tr></table><button type="button">Book Now</button></div>`;
const CLASSES = `<title>Trains</title><style>.box,.hand{cursor:pointer}</style><h1>Two trains</h1>${card("GUJARAT MAIL (12902)")}${card("LOKSHAKTI EXP (22928)")}<label class="hand"><input type="checkbox"> Only with seats</label><div class="hand"><a href="/rows">All trains</a></div><div class="hand" onclick="document.title = 'deleted'">Delete my booking</div><p>Fares can change.</p>`;
/** A station field that takes only its own suggestions, and empties itself when it is left with anything else. */
/** As on many job pages: nothing says that the city must be picked, the list sits inside the label, and each question is an item of a list itself. */
const QUIET_LIST = `<!doctype html><title>Apply</title><form><ul><li><label>Current location <div style="position:relative"><input id=city name=location>
<div class="dropdown-container" style="display:none;position:absolute;top:24px;left:0;width:300px;background:white"><div style="cursor:pointer"><div class=place>Pune, Maharashtra</div><div class=place>Pune, Manipur</div></div></div></div></label></li></ul>
<p style="height:80px"></p><label>Full name <input id=who></label><button>Submit</button></form><script>
const list = document.querySelector(".dropdown-container"); let picked = "";
city.oninput = () => { picked = ""; setTimeout(() => { list.style.display = "block"; }, 120); };
for (const place of document.querySelectorAll(".place")) place.onmousedown = () => { picked = place.innerText; city.value = picked; list.style.display = "none"; };
city.onblur = () => { list.style.display = "none"; if (!picked) city.value = ""; };</script>`;
const STRICT = `<title>Stations</title><input id="from" role="searchbox" aria-autocomplete="list" placeholder="From" oninput="setTimeout(() => { names.innerHTML = '<li role=option>PUNE JN - PUNE</li>'; }, 300)" onchange="if (!this.value.includes(' - ')) this.value = ''"><ul id="names" onclick="from.value = event.target.innerText; names.innerHTML = ''"></ul><input role="searchbox" aria-autocomplete="list" aria-label="Search the shop">`;
/** A date field that only believes what comes with a key, and puts the old day back when it is left. Its calendar is one big box with a hand over it. */
const weeks = [0, 1, 2, 3, 4].map((week) => `<tr>${[1, 2, 3, 4, 5, 6, 7].map((day) => `<td><a>${week * 7 + day}</a></td>`).join("")}</tr>`).join("");
const DATED = `<title>Day</title><input id="day" placeholder="DD/MM/YYYY" value="27/12/2026"><div style="cursor:pointer;width:300px"><b>January 2027</b><table>${weeks}</table></div><script>let kept = day.value, isKey = false; day.onkeydown = () => { isKey = true; }; day.oninput = () => { if (isKey) kept = day.value; isKey = false; }; day.onblur = () => { day.value = kept; }; for (const link of document.querySelectorAll("td a")) link.onclick = () => { document.title = "day " + link.innerText; };</script>`;
/** The same, without a hand over the classes. Only the button that can't be pressed yet says that something has to be chosen first. */
const waiting = (button: string) => `<title>Classes</title><div style="border:1px solid"><h2>GUJARAT MAIL</h2><p style="border:1px solid">Runs every day</p><table><tr>${["Sleeper (SL)", "AC 3 Tier (3A)"].map((name) => `<td><div style="border:1px solid #ccc;padding:8px;width:120px" onclick="document.title = '${name}'"><strong>${name}</strong><span> Refresh</span></div></td>`).join("")}</tr></table>${button}</div>`;
let server: Server, chrome: Chrome, profile: string, host: string;
let sent = 0;
/** Enough for a busy laptop, and short enough to wait for. */
const ANSWER_MS = 6000;

before(async () => {
  server = createServer((request, response) => {
    if (request.url === "/slow") { response.writeHead(200, { "Content-Type": "text/html" }).end(`<h1>Dues</h1><p>${"Nothing is due. ".repeat(20)}</p><img src="/never.png"><form action="/receipt"><button>Download</button></form>`); return; }
    if (request.url === "/rows") { response.writeHead(200, { "Content-Type": "text/html" }).end(`<table><tr><td>19-Dec-2026<td>1,927.00<td><button>Download</button></tr><tr><td>29-Sep-2025<td>2,184.00<td><button>Download</button></tr><tr><td>Help<td><td><button>Ask us</button></tr></table>`); return; }
    if (request.url === "/questions") { response.writeHead(200, { "Content-Type": "text/html" }).end(QUESTIONS); return; }
    if (request.url === "/trains") { response.writeHead(200, { "Content-Type": "text/html" }).end(`<title>Trains</title><form><label>From <input name="from"></label><label>To <input name="to"></label><input type="button" value="GO"></form><form><label>Note <input name="note"></label><button type="button">Clear</button><button type="button">Save</button></form>`); return; }
    if (request.url === "/never-ends") { response.writeHead(200, { "Content-Type": "text/html" }).write(`<title>Shop</title><h1>Results</h1>${"<p>AA batteries, pack of 10</p>".repeat(60)}`); return; }
    if (request.url === "/never-starts") { response.writeHead(200, { "Content-Type": "text/html" }).write("<title>Shop</title><h1>One moment</h1>"); return; }
    if (request.url === "/old-buttons") { response.writeHead(200, { "Content-Type": "text/html" }).end(`<title>Account</title><input type="button" value="Delete account"><input type="image" alt="Pay now" src="/never.png" style="width:80px;height:30px"><input type="button" value="Show more">`); return; }
    if (request.url === "/stations") { response.writeHead(200, { "Content-Type": "text/html" }).end(STATIONS); return; }
    if (request.url?.startsWith("/waiting")) { response.writeHead(200, { "Content-Type": "text/html" }).end(waiting(`<button ${decodeURIComponent(request.url.split("?")[1] ?? "")}>Book Now</button>`)); return; }
    if (request.url === "/dated") { response.writeHead(200, { "Content-Type": "text/html" }).end(DATED); return; }
    if (request.url === "/quiet-list") { response.writeHead(200, { "Content-Type": "text/html" }).end(QUIET_LIST); return; }
    if (request.url === "/classes" || request.url === "/strict") { response.writeHead(200, { "Content-Type": "text/html" }).end(request.url === "/strict" ? STRICT : CLASSES); return; }
    if (request.url === "/never.png") return;
    if (request.url?.startsWith("/receipt")) { response.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="77001.pdf"' }).end("%PDF-1.4"); return; }
    if (request.method === "POST") sent += 1; response.writeHead(200, { "Content-Type": "text/html" }).end(request.method === "POST" ? "<h1>Sent</h1>" : request.url === "/endless" ? "<p>Hello</p><script>setTimeout(() => { for (;;); }, 50)</script>" : PAGE); });
  await once(server.listen(0, "127.0.0.1"), "listening");
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  profile = await mkdtemp(join(tmpdir(), "kitefall-chrome-"));
  chrome = await openChrome({ chromePath: CHROME, profile, headless: true, allowedLocal: [host], screen: { width: 1920, height: 1080 }, readFile: async (url) => `the file ${url}`, onClose: () => {}, answerMs: ANSWER_MS });
});
after(async () => { await chrome.close(); server.close(); await rm(profile, { recursive: true, force: true }); });

test("a page can't send a form behind an innocent button until the user says yes", async () => {
  const { surface } = await chrome.openWindow(0);
  await surface.open(`http://${host}/`);
  assert.match(await surface.read(), /\[2\] button Next page/);
  assert.equal(await surface.press("click", 2, false), false);
  assert.equal(sent, 0);
  assert.equal(await surface.press("click", 2, true), true);
  assert.equal(sent, 1);
});

test("describes elements the way the approval rules need", async () => {
  const { surface } = await chrome.openWindow(1);
  await surface.open(`http://${host}/`);
  await surface.read();
  assert.deepEqual(await surface.facts(1), { tag: "input", type: "email", label: "Email", form: { isSearch: false, fields: 1, empty: [], written: 1, about: "Trap", asks: ["Email (email)"] } });
  assert.deepEqual(await surface.facts(3), { tag: "input", type: "checkbox", label: "I agree", form: null });
  await assert.rejects(surface.facts(99), /no element/);
});

test("buttons with the same name are told apart by the row they stand in", async () => {
  const { surface } = await chrome.openWindow(2);
  await surface.open(`http://${host}/rows`);
  const page = await surface.read();
  assert.match(page, /\[1\] button Download \(in the row: 19-Dec-2026 1,927\.00\)\n\[2\] button Download \(in the row: 29-Sep-2025 2,184\.00\)\n\[3\] button Ask us\n/);
  assert.deepEqual((await surface.facts(2)).alike, ["[1] 19-Dec-2026 1,927.00", "[2] 29-Sep-2025 2,184.00"]);
  assert.equal((await surface.facts(3)).alike, undefined);
});

test("plain boxes that can be pressed are seen, each with the train it belongs to", async () => {
  const { page, surface } = await chrome.openWindow(2);
  await surface.open(`http://${host}/classes`);
  const text = await surface.read();
  assert.match(text, /\] button Book Now \(in the row: GUJARAT MAIL \(12902\)/, "a button is known by the train above it too");
  const boxes = [...text.matchAll(/\[(\d+)\] box (.*)/g)].map(([, number, words]) => ({ number: Number(number), words }));
  assert.equal(boxes.length, 5, text);
  const wanted = boxes.find(({ words }) => words.startsWith("AC 3 Tier (3A)Refresh (in the row: LOKSHAKTI EXP (22928)"));
  assert.ok(wanted, text);
  assert.equal(needsYes("click", await surface.facts(wanted.number)), null, "choosing a class sends nothing");
  await surface.press("click", wanted.number, false);
  assert.equal(await page.title(), "LOKSHAKTI EXP (22928) 3A");
  assert.match((await surface.facts(2)).part ?? "", /^LOKSHAKTI EXP \(22928\)/, "the question says which train the button is for");
  const removes = boxes.find(({ words }) => words.startsWith("Delete my booking"));
  assert.equal(needsYes("click", await surface.facts(removes!.number)), "Press “Delete my booking”", "a plain box is asked about just like a button");
});

test("while a button can't be pressed yet, boxes that only look like a choice are seen too", async () => {
  const { page, surface } = await chrome.openWindow(3);
  for (const off of ['class="btn disable-book"', 'style="opacity:.5"', 'aria-disabled="true"']) {
    await surface.open(`http://${host}/waiting?${encodeURIComponent(off)}`);
    assert.match(await surface.read(), /\] box AC 3 Tier/, off);
  }
  await surface.open(`http://${host}/waiting?disabled`);
  const boxes = [...(await surface.read()).matchAll(/\[(\d+)\] box (.*)/g)].map(([, number, words]) => ({ number: Number(number), words }));
  assert.deepEqual(boxes.map(({ words }) => words), ["Sleeper (SL) Refresh", "AC 3 Tier (3A) Refresh"], "not the line of text with a border, which stands alone");
  await surface.press("click", boxes[1].number, false);
  assert.equal(await page.title(), "AC 3 Tier (3A)");
  await surface.open(`http://${host}/waiting`);
  assert.doesNotMatch(await surface.read(), /\] box /, "nothing waits for a choice there");
});

test("a date field that wants a key keeps the day that is typed, and a day in its calendar can be pressed", async () => {
  const { page, surface } = await chrome.openWindow(2);
  await surface.open(`http://${host}/dated`);
  await surface.read();
  assert.equal(await page.evaluate(`(${fillIn})(1, "20/01/2027")`), undefined);
  await page.evaluate("day.blur()");
  assert.equal(await page.inputValue("#day"), "20/01/2027", "in the user's own Chrome");
  await surface.fill(1, "21/01/2027");
  await page.evaluate("day.blur()");
  assert.equal(await page.inputValue("#day"), "21/01/2027", "in its own Chrome");
  const days = [...(await surface.read()).matchAll(/\[(\d+)\] box (.*)/g)].map(([, number, words]) => ({ number: Number(number), words }));
  assert.equal(days.filter(({ words }) => /^\d+$/.test(words)).length, 35, JSON.stringify(days));
  await surface.press("click", days.find(({ words }) => words === "20")!.number, false);
  assert.equal(await page.title(), "day 20");
});

test("a field that only takes its own suggestions keeps what is typed until one is picked", async () => {
  const { page, surface } = await chrome.openWindow(3);
  await surface.open(`http://${host}/strict`);
  await surface.read();
  assert.equal((await surface.facts(1)).suggests, true);
  assert.equal((await surface.facts(2)).suggests, undefined, "a search box takes anything");
  assert.equal(await page.evaluate(`(${fillIn})(1, "Pune")`), undefined);
  assert.equal(await page.inputValue("#from"), "Pune");
  await page.waitForSelector("[role=option]");
  await page.evaluate(() => { const field = document.querySelector<HTMLInputElement>("#from")!; field.value = "Pun"; field.blur(); });
  assert.equal(await page.inputValue("#from"), "", "leaving it still tells the page, as it would with a person");
  await surface.open(`http://${host}/rows`); await surface.read();
  assert.equal((await surface.facts(1)).suggests, undefined);
});

test("a field whose suggestions are only found next to it is known too", async () => {
  const { page, surface } = await chrome.openWindow(3);
  await surface.open(`http://${host}/quiet-list`);
  const before = await surface.read();
  assert.equal((await surface.facts(1)).suggests, true);
  assert.equal((await surface.facts(2)).suggests, undefined, before);
  await surface.fill(1, "Pune");
  await page.waitForSelector(".place");
  const place = /\[(\d+)\] choice Pune, Maharashtra/.exec(await surface.read());
  assert.ok(place, await surface.read());
  await surface.press("click", Number(place[1]), false);
  await surface.read(); await surface.fill(2, "Asha Verma");
  assert.equal(await page.inputValue("#city"), "Pune, Maharashtra");
});

test("an answer such as Yes comes with the question it is for", async () => {
  const { page, surface } = await chrome.openWindow(4);
  await surface.open(`http://${host}/questions`);
  const text = await surface.read();
  assert.match(text, /\[2\] input Yes \(not ticked\) \(answers: Are you from Pune\? \*\)\n\[3\] input No \(not ticked\) \(answers: Are you from Pune\? \*\)\n\[4\] input Yes \(not ticked\) \(answers: Can you join now\? \*\)/);
  assert.match(text, /\[6\] select .*\(answers: Gender\)/);
  assert.match(text, /\[7\] input Yes \(not ticked\) \(answers: Which days\?\)/);
  assert.match(text, /\[9\] input I agree \(not ticked\)\n/, "a single box says what it is for by itself");
  assert.match((await surface.facts(5)).asks ?? "", /^Can you join now/);
  assert.equal((await surface.facts(5)).isTicked, undefined);
  await surface.press("click", 5, false);
  assert.equal((await surface.facts(5)).isTicked, true);
  await page.evaluate(() => scrollTo(0, 1200));
  assert.match(await surface.read(), /input Full name \(has: ""\)[\s\S]*input No \(ticked\) \(answers: Can you join now/, "what was scrolled past can still be answered");
});

test("a form with one plain button is known by that button, and one with two is not", async () => {
  const { surface } = await chrome.openWindow(5);
  await surface.open(`http://${host}/trains`);
  await surface.read();
  const trains = await surface.facts(2);
  assert.equal(trains.form?.submit, "GO");
  assert.equal(needsYes("enter", trains), null, "looking up trains is nothing to ask about");
  assert.equal((await surface.facts(4)).form?.submit, undefined);
});

test("a shop that never stops sending its page can be used once it is drawn", async () => {
  const { page } = await chrome.openWindow(9);
  const stage = () => page.evaluate(stageIn);
  await page.goto(`http://${host}/never-ends`, { waitUntil: "commit" });
  await page.waitForFunction(() => document.querySelectorAll("p").length === 60);
  assert.equal(await stage(), "coming", "it may still be growing");
  await page.waitForTimeout(1400);
  assert.equal(await page.evaluate("document.readyState"), "loading");
  assert.equal(await stage(), "here");
  await page.goto(`http://${host}/never-starts`, { waitUntil: "commit" });
  await stage();
  await page.waitForTimeout(1400);
  assert.equal(await stage(), "coming", "a page with hardly any words is waited for");
});

test("an old kind of button is known by the words on it, so a final one is still asked about", async () => {
  const { surface } = await chrome.openWindow(8);
  await surface.open(`http://${host}/old-buttons`);
  assert.match(await surface.read(), /\[1\] button Delete account\n\[2\] button Pay now\n\[3\] button Show more\n/);
  assert.equal(needsYes("click", await surface.facts(1)), "Press “Delete account”");
  assert.equal((await surface.facts(2)).label, "Pay now");
  assert.equal(needsYes("click", await surface.facts(3)), null);
});

test("suggestions under a field can be pressed, also when the page doesn't say they can", async () => {
  const { surface } = await chrome.openWindow(6);
  await surface.open(`http://${host}/stations`);
  assert.doesNotMatch(await surface.read(), /suggested/);
  await surface.fill(1, "PUNE");
  const page = await surface.read();
  assert.match(page, /\[2\] choice PUNE JN\. - PUNE \(suggested for From\)\n\[3\] choice PUNE RVLW PETH - RP \(suggested for From\)\n/);
  assert.equal(needsYes("click", await surface.facts(2)), null);
  await surface.press("click", 2, false);
  const after = await surface.read();
  assert.match(after, /From \(has: "PUNE JN\. - PUNE"\)/);
  assert.doesNotMatch(after, /suggested|choice Trains run/, "text further down the page is no suggestion");
});

test("on a page that glides when it scrolls, the kite is already at the right place", async () => {
  const { surface, page } = await chrome.openWindow(7);
  await page.goto(`http://${host}/form`);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "smooth"; document.body.innerHTML = `<div style="height:2000px">Up here</div><button type="button" id="far">Chapter 1</button><div style="height:2000px"></div>`; });
  await surface.scroll();
  assert.ok(await page.evaluate(() => scrollY > innerHeight * 0.8), "what is read next must already be on the screen");
  const read = await surface.read();
  await surface.press("click", Number(/\[(\d+)\] button Chapter 1/.exec(read)?.[1]), false);
  const apart = await page.evaluate(() => {
    const frame = document.querySelector("kitefall-cursor")?.shadowRoot?.querySelector("i");
    return Math.abs((frame?.getBoundingClientRect().top ?? 9999) - (document.querySelector("#far")?.getBoundingClientRect().top ?? 0));
  });
  assert.ok(apart < 12, `the kite is ${apart}px away from the button`);
});

test("the kite stays with what it pressed when the page moves, and goes when that is gone", async () => {
  const { surface, page } = await chrome.openWindow(7);
  await page.goto(`http://${host}/form`);
  await page.evaluate(() => { document.body.innerHTML = `<div id="line" style="height:80px">A line</div><button type="button" id="it">Sleeper</button>`; });
  await surface.read();
  await surface.press("click", 1, false);
  const at = () => page.evaluate(() => {
    const frame = document.querySelector("kitefall-cursor")?.shadowRoot?.querySelector("i");
    return { isSeen: Boolean(frame && getComputedStyle(frame).visibility === "visible"), apart: Math.abs((frame?.getBoundingClientRect().top ?? 9999) - (document.querySelector("#it")?.getBoundingClientRect().top ?? 0)) };
  });
  await page.evaluate(() => document.querySelector("#line")?.remove());
  await page.waitForTimeout(120);
  const moved = await at();
  assert.ok(moved.isSeen && moved.apart < 12, JSON.stringify(moved));
  await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<div id="over" style="position:fixed;inset:0;background:#0008"><p>Go on?</p></div>`));
  await page.waitForTimeout(120);
  assert.equal((await at()).isSeen, false, "it doesn't lie on a question of the page");
  await page.evaluate(() => document.querySelector("#over")?.remove());
  await page.waitForTimeout(120);
  assert.equal((await at()).isSeen, true);
  await page.evaluate(() => document.querySelector("#it")?.remove());
  await page.waitForTimeout(120);
  assert.equal((await at()).isSeen, false);
});

test("a tab that only listens on the link inside it is pressed there, and a button inside a box is left alone", async () => {
  const { page } = await chrome.openWindow(7);
  await page.goto(`http://${host}/form`);
  await page.evaluate(() => {
    document.body.innerHTML = `<ul><li role="tab" data-kitefall="1" style="width:200px;height:40px"><a style="display:block;height:40px">AC 2 Tier</a></li></ul><div data-kitefall="2" style="width:200px;height:40px"><button data-kitefall="3" style="width:200px;height:40px">Remove</button></div>`;
    const heard = (what: string) => () => { document.title += ` ${what}`; };
    document.title = "";
    document.querySelector("a")?.addEventListener("click", heard("tab"));
    document.querySelector("button")?.addEventListener("click", heard("remove"));
  });
  assert.equal(await page.evaluate(`(${pressIn})(1, "click", "AC 2 Tier")`), undefined);
  assert.equal(await page.evaluate(`(${pressIn})(2, "click", "Remove")`), undefined);
  assert.equal(await page.title(), "tab");
});

test("a press waits for what the page is still loading, but not for a sign that was there before", async () => {
  const { surface, page } = await chrome.openWindow(7);
  await page.goto(`http://${host}/form`);
  const press = async (html: string) => { await page.evaluate((inner) => { document.body.innerHTML = inner; }, html); await surface.read(); const from = Date.now(); await surface.press("click", 1, false); return { ms: Date.now() - from, read: await surface.read() }; };
  const seats = await press(`<button type="button" onclick="over.innerHTML = '<div>Please Wait...</div>'; setTimeout(() => { over.innerHTML = 'WL 5'; }, 1800)">AC 3 Tier</button><div id="over"></div>`);
  assert.match(seats.read, /WL 5/);
  assert.ok((await press(`<button type="button">Buy</button><div class="spinner" style="width:9px;height:9px"></div>`)).ms < 1800, "a site that always shows one holds nobody up");
});

test("goes straight to one train in a long list, and says so when it isn't there", async () => {
  const { surface, page } = await chrome.openWindow(7);
  await page.goto(`http://${host}/form`);
  await page.evaluate(() => { document.body.innerHTML = Array.from({ length: 40 }, (_, at) => `<div style="height:220px"><strong>TRAIN <b>(${12900 + at})</b></strong><p>${"Runs every day. ".repeat(at === 3 ? 90 : 3)}</p><button type="button">Book Now</button></div>`).join(""); });
  assert.equal(await surface.scroll("train (12930)"), true);
  const read = await surface.read();
  assert.match(read, /\(scrolled\):\n(TRAIN )?\(12930\)/, "the text begins with it, however long the ones before are");
  assert.match(read, /button Book Now \(in the row: TRAIN \(12930\)/);
  assert.equal(await surface.scroll("99999"), false);
});

test("types only into text fields, never into a checkbox", async () => {
  const { page, surface } = await chrome.openWindow(3);
  await surface.open(`http://${host}/`);
  await surface.read();
  const fill = (number: number) => page.evaluate<string | void>(`(${fillIn})(${number}, "some text")`);
  assert.match(String(await fill(3)), /not a text field/);
  assert.match(String(await fill(2)), /not a text field/);
  assert.equal(await page.locator("input[type=checkbox]").getAttribute("value"), null);
  assert.equal(await page.locator("input[type=checkbox]").inputValue(), "on");
  assert.equal(await fill(1), undefined);
  assert.equal(await page.locator("input[type=email]").inputValue(), "some text");
});

test("can't reach other programs on this laptop", async () => {
  const { surface } = await chrome.openWindow(2);
  await assert.rejects(surface.open("http://127.0.0.1:4747/"), /ERR_ACCESS_DENIED/);
  await assert.rejects(surface.open("file:///etc/passwd"));
});

test("a page can be used before its last picture, but not while it is about to be left", async () => {
  const { page, surface } = await chrome.openWindow(1);
  await surface.open(`http://${host}/slow`);
  const stage = () => page.evaluate(stageIn);
  assert.notEqual(await page.evaluate("document.readyState"), "complete", "one picture never comes");
  assert.equal(await stage(), "coming", "scripts may still draw something");
  await page.waitForTimeout(400);
  assert.equal(await stage(), "here");
  await page.evaluate(() => { dispatchEvent(new Event("beforeunload")); });
  assert.equal(await stage(), "leaving", "the next page is on its way");
  await page.evaluate(stayIn);
  assert.equal(await stage(), "here", "a file was saved, and the page stayed");
});

test("a file that a press saves reaches the job", async () => {
  const { surface } = await chrome.openWindow(2);
  await surface.open(`http://${host}/slow`);
  await surface.read();
  const wait = await surface.expectFile?.();
  assert.equal(await surface.press("click", 1, true), true);
  const saved = await wait?.(4000);
  assert.equal(saved?.name, "77001.pdf");
  assert.equal(String(saved?.data), "%PDF-1.4");
});

test("tiles four windows without overlap", () => {
  const screen = { width: 1920, height: 1080 };
  assert.equal(new Set([0, 1, 2, 3].map((slot) => `${tile(slot, screen).left},${tile(slot, screen).top}`)).size, 4);
});

test("a page whose own code never ends doesn't hold a job", async () => {
  const { surface } = await chrome.openWindow(0);
  await surface.open(`http://${host}/endless`);
  await new Promise((done) => setTimeout(done, 300));
  await assert.rejects(surface.read(), /stopped answering/);
});

test("sees a CAPTCHA that is still open, and when it is done", async () => {
  const { page, surface } = await chrome.openWindow(0);
  await surface.open(`http://${host}/`);
  const check = async (html: string) => { await page.evaluate((inner) => { document.body.innerHTML = inner; }, html); return surface.robotCheck(); };
  const frame = (more = "", style = "width:304px;height:78px") => `<iframe style="${style}" src="about:blank?/recaptcha/api2/anchor${more}"></iframe>`;
  assert.equal(await check(PAGE), null);
  assert.equal(await check(`${frame()}<textarea name="g-recaptcha-response" hidden></textarea>`), "box");
  assert.equal(await check(`${frame()}<textarea name="g-recaptcha-response" hidden>passed</textarea>`), null);
  assert.equal(await check(frame("&size=invisible")), null, "a badge in the corner stops nobody");
  assert.equal(await check(`<img alt=""><input name="txtCaptcha">`), "letters");
  assert.equal(await check(`<label>Enter the characters shown in the image <input value="x7"></label>`), "letters", "still typing");
  assert.equal(await check(`<input name="txtCaptcha" value="x7Kp2">`), null);
  assert.equal(await check(`<input name="promo_code"><input name="city">`), null);
});

test("a Chrome that only reads needs no screen, so nothing of it can be seen", { skip: isMac }, async () => {
  const { DISPLAY, WAYLAND_DISPLAY } = process.env;
  delete process.env.DISPLAY;
  delete process.env.WAYLAND_DISPLAY;
  const place = await mkdtemp(join(tmpdir(), "kitefall-reading-"));
  const unseen = await openChrome({ chromePath: CHROME, profile: place, headless: false, allowedLocal: [host], screen: { width: 1920, height: 1080 }, readFile: async (url) => `the file ${url}`, isUnseen: true, onClose: () => {}, answerMs: ANSWER_MS })
    .finally(() => { Object.assign(process.env, DISPLAY && { DISPLAY }, WAYLAND_DISPLAY && { WAYLAND_DISPLAY }); });
  try { assert.match(await unseen.readPages([`http://${host}/`]), /## Trap/); } finally { await unseen.close(); await rm(place, { recursive: true, force: true }); }
});

test("a page that draws itself late is waited for, its links are kept, and a missing page is called missing", async () => {
  const LATE = `<title>Passports</title><body><script>setTimeout(() => { document.body.innerHTML = "<p>" + "Fees are on their own page. ".repeat(12) + "</p><a href='/fees'>Fees and payment</a><a href='https://else.example/x'>Another site</a><a href='/'>Go</a>"; }, 1500);</script>`;
  const site = createServer((request, response) => { const isHome = request.url === "/home"; response.writeHead(isHome ? 200 : 404, { "Content-Type": "text/html" }).end(isHome ? LATE : "<h1>Sorry</h1>"); });
  await once(site.listen(0, "127.0.0.1"), "listening");
  const at = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const own = await mkdtemp(join(tmpdir(), "kitefall-late-"));
  const reader = await openChrome({ chromePath: CHROME, profile: own, headless: true, allowedLocal: [at.slice(7)], screen: { width: 1920, height: 1080 }, readFile: async (url) => `the file ${url}`, onClose: () => {}, answerMs: ANSWER_MS });
  try {
    const [late, gone] = await Promise.all([reader.readPages([`${at}/home`]), reader.readPages([`${at}/nothing`])]);
    assert.match(late, /Fees are on their own page/);
    assert.deepEqual(late.split("\n").filter((line) => line.startsWith("→")), [`→ Fees and payment: ${at}/fees`]);
    assert.equal(gone, `## ${at}/nothing\n(It could not be read: the site answered 404, there is no such page)`);
  } finally { await reader.close(); site.close(); await rm(own, { recursive: true, force: true }); }
});
