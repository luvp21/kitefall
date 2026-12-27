import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chrome, type Window, openChrome } from "../src/browser.ts";
import { THEIRS, markFor, markToApprove, markToAsk } from "../src/circle.ts";
import { CHROME } from "../src/system.ts";

const SIGN_IN = `<form><label>Customer ID <input name="user"></label><label>Password <input name="pw" type="password"></label><button>Sign in</button></form>
<form><label>New password <input name="new" type="password"></label><button>Register</button></form>`;
const CODE = `<form style="margin-top:1800px"><label>Enter OTP <input name="otp" maxlength="6"></label><button type="button">Send again</button><button>Pay ₹1,240</button></form><div style="height:1500px"></div>`;
const BOXES = `<h1>Enter the 6-digit code</h1><div>${`<input maxlength="1" size="1">`.repeat(6)}</div><button>Verify</button>`;
const LETTERS = `<form><label>City <input name="city"></label><img alt="" width="120" height="40"><input name="txtCaptcha"><button>Submit</button></form>`;
const AGES = `<form><label>Full name <input name="who" value="Asha Verma"></label><label>Age <input name="age"></label><button>Continue</button></form><script>window.heard = ""; document.addEventListener("keydown", ({ key }) => { window.heard += key; }); document.querySelector("form").onsubmit = (event) => { event.preventDefault(); document.title = "sent"; };</script>`;
const PAGES: Record<string, string> = {
  "/ages": AGES,
  "/sign-in": SIGN_IN, "/code": CODE, "/boxes": BOXES, "/letters": LETTERS, "/plain": "<h1>Nothing to do here</h1><button>Go on</button>",
  "/no-form": `<input name="q" placeholder="Search"><div style="margin-top:400px"><p><input name="mail" type="email"><p><input name="pw" type="password"><p><button>Sign in</button></div>`,
  "/modal": `<input name="q"><dialog id="d"><form><label>Card number <input name="card"></label><label>CVV <input name="cvv"></label><button>Pay now</button></form></dialog><script>d.showModal()</script>`,
};
/** As strict as the pages of banks and of Google are. */
const STRICT = { "Content-Security-Policy": "default-src 'none'; style-src 'self'; script-src 'none'; require-trusted-types-for 'script'" };
let server: Server, chrome: Chrome, profile: string, at: string;
const mark = markFor({ number: null, what: "Sign in", language: "English" });

before(async () => {
  server = createServer(({ url = "/" }, response) => { const isStrict = url.startsWith("/strict"); response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...(isStrict ? STRICT : {}) }).end(`<!doctype html><title>Page</title>${PAGES[url.replace("/strict", "")] ?? ""}`); });
  await once(server.listen(0, "127.0.0.1"), "listening");
  at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  profile = await mkdtemp(join(tmpdir(), "kitefall-circle-"));
  chrome = await openChrome({ chromePath: CHROME, profile, headless: true, allowedLocal: [at.slice(7)], screen: { width: 1920, height: 1080 }, readFile: async () => "", onClose: () => {} });
});
after(async () => { await chrome.close(); server.close(); await rm(profile, { recursive: true, force: true }); });

async function open(path: string): Promise<Window> {
  const window = await chrome.openWindow(0);
  await window.surface.open(at + path);
  await window.surface.read();
  return window;
}
/** What the loop goes around, by name, and what the tag next to it says. */
const circled = ({ page }: Window) => page.evaluate(() => {
  const inside = document.querySelector("kitefall-circle")?.shadowRoot;
  const loop = inside?.querySelector(".loop")?.getBoundingClientRect();
  if (!inside || !loop) return null;
  const all = [...document.querySelectorAll<HTMLElement>("input,button")].filter((element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.left >= loop.left && box.right <= loop.right && box.top >= loop.top && box.bottom <= loop.bottom;
  });
  return { around: all.map((element) => element.getAttribute("name") ?? element.innerText), says: inside.querySelector("p")?.textContent, isInSight: loop.top >= 0 && loop.bottom <= innerHeight };
});
const until = async (window: Window, name: string) => {
  for (let look = 0; look < 40; look += 1) { if ((await circled(window))?.around[0] === name) return circled(window); await window.page.waitForTimeout(100); }
  return circled(window);
};

test("a sign-in is circled field by field, and then its button, never the form next to it", async () => {
  const window = await open("/sign-in");
  assert.equal(await window.surface.circle(mark), "open");
  assert.deepEqual((await circled(window))?.around, ["user"], "the name comes before the password");
  await window.page.fill("[name=user]", "4411");
  await window.page.focus("[name=pw]");
  assert.deepEqual((await until(window, "pw"))?.around, ["pw"]);
  await window.page.fill("[name=pw]", "made-up");
  const last = await until(window, "Sign in");
  assert.deepEqual([last?.around, last?.says], [["Sign in"], "Check it, then press this yourself"]);
});

test("without a form around it, the name above the password still comes first, and a search box doesn't", async () => {
  const window = await open("/no-form");
  await window.surface.circle(mark);
  assert.deepEqual((await circled(window))?.around, ["mail"]);
});

test("the place for a code is brought into sight, and the circle stays with it", async () => {
  const window = await open("/code");
  await window.surface.circle(mark);
  assert.deepEqual(await circled(window), { around: ["otp"], says: "Type your code here", isInSight: true });
  await window.page.mouse.wheel(0, 120);
  await window.page.waitForTimeout(300);
  assert.deepEqual((await circled(window))?.around, ["otp"]);
  await window.page.locator("[name=otp]").pressSequentially("482913");
  assert.deepEqual((await until(window, "Pay ₹1,240"))?.around, ["Pay ₹1,240"], "not the button that sends another code");
});

test("six little boxes for one code are one place", async () => {
  const window = await open("/boxes");
  await window.surface.circle(mark);
  assert.equal((await circled(window))?.around.length, 6);
  for (const box of await window.page.locator("input").all()) await box.fill("7");
  assert.deepEqual((await until(window, "Verify"))?.around, ["Verify"]);
  assert.doesNotMatch(await window.surface.read(), /has: "7"/, "nobody reads the code");
});

test("a CAPTCHA is circled, and once it is done nothing is", async () => {
  const window = await open("/letters");
  assert.equal(await window.surface.robotCheck(), "letters");
  assert.equal(await window.surface.circle(mark), "open");
  const { around, says } = (await circled(window))!;
  assert.deepEqual([around, says], [["txtCaptcha"], "Type the answer here"]);
  await window.page.fill("[name=txtCaptcha]", "x7Kp2");
  assert.equal(await window.surface.robotCheck(), null);
  await window.page.waitForTimeout(1200);
  assert.equal(await window.surface.circle(mark), "clear", "the job sends the form itself, after a yes");
});

test("the element the agent names is circled when nothing private is open", async () => {
  const window = await open("/plain");
  assert.equal(await window.surface.circle(mark), "clear");
  assert.equal(await circled(window), null);
  const done = window.page.locator("kitefall-circle button");
  await done.waitFor({ timeout: 6000 });
  assert.equal(await window.page.locator("kitefall-circle p").innerText(), "Sign in", "after a while the tag is there without a circle");
  await done.click();
  assert.equal(await window.surface.circle(mark), "done");
  await window.surface.circle(null);
  const what = "Press this once you have read the page. After that the college sends you a letter by post, which can take some weeks to arrive";
  assert.equal(await window.surface.circle(markFor({ number: 1, what, language: "English" })), "open");
  const { around, says } = (await circled(window))!;
  assert.deepEqual(around, ["Go on"]);
  assert.ok(says!.length <= 90 && what.startsWith(says!.replace(/…$/, "")), says!);
});

test("only the user can say it is done, and the page stays usable under the circle", async () => {
  const window = await open("/code");
  await window.surface.circle(mark);
  const isFree = await window.page.evaluate(() => { const { left, top, width, height } = document.querySelector("[name=otp]")!.getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2)?.getAttribute("name"); });
  assert.equal(isFree, "otp");
  await window.page.evaluate(() => document.querySelector("kitefall-circle")?.shadowRoot?.querySelector("button")?.click());
  assert.equal(await window.surface.circle(mark), "open", "a page can't press it");
  await window.page.locator("kitefall-circle button").click();
  assert.equal(await window.surface.circle(mark), "done");
  assert.equal(await window.surface.circle(null), "clear");
  assert.equal(await circled(window), null);
});

test("when Kitefall is closed, its circle doesn't stay behind", async () => {
  const window = await open("/code");
  await window.surface.circle(mark);
  await window.page.evaluate(() => { const { now } = Date; Date.now = () => now() + 60_000; });
  await window.page.waitForTimeout(600);
  assert.equal(await circled(window), null);
});

test("it works on strict pages, over a pop-up on the page, and again on the next page", async () => {
  const window = await open("/strict/sign-in");
  await window.surface.circle(mark);
  assert.deepEqual((await circled(window))?.around, ["user"]);
  await window.surface.fill(1, "4411");
  assert.equal(await window.page.evaluate(() => getComputedStyle(document.querySelector("kitefall-cursor")!.shadowRoot!.querySelector("i")!).borderTopWidth), "2px", "the pointer too");
  await window.surface.open(`${at}/modal`);
  assert.equal(await window.surface.circle(mark), "open");
  assert.deepEqual((await circled(window))?.around, ["card"]);
  await window.page.locator("kitefall-circle button").click({ timeout: 2000 });
  assert.equal(await window.surface.circle(mark), "done");
});

test("what the user typed in a private field is never read, only that it is there", async () => {
  const window = await open("/modal");
  await window.page.fill("[name=card]", "4111111111111111");
  const page = await window.surface.read();
  assert.doesNotMatch(page, /4111/);
  assert.match(page, /Card number \(private, filled in\)/);
  assert.match(page, /CVV \(private, empty\)/);
});

test("in the user's own Chrome the extension draws it, apart from the page's own scripts", async () => {
  const window = await open("/code");
  const session = await window.page.context().newCDPSession(window.page);
  const { frameTree } = await session.send("Page.getFrameTree");
  const { executionContextId } = await session.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id });
  const executeScript = async ({ func, args }: { func: () => unknown; args: unknown[] }) => {
    const { result, exceptionDetails } = await session.send("Runtime.callFunctionOn", { functionDeclaration: String(func), arguments: args.map((value) => ({ value })), executionContextId, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return [{ result: result.value ?? null }];
  };
  Object.assign(globalThis, { chrome: { tabs: { get: async () => ({ status: "complete", url: window.page.url(), windowId: 1 }) }, scripting: { executeScript } } });
  const { obey } = await import(new URL("../extension/tab.js", import.meta.url).href);
  const order = (name: string, ...args: unknown[]) => obey({ tabId: 1, site: null, name, args });
  assert.equal(await order("circle", mark), "open");
  assert.deepEqual((await circled(window))?.around, ["otp"]);
  assert.equal(await window.page.evaluate(() => "kitefallCircle" in globalThis), false);
  await window.page.fill("[name=otp]", "482913");
  assert.doesNotMatch(await order("read"), /482913/);
  await window.page.locator("kitefall-circle button").click();
  assert.equal(await order("circle", mark), "done");
  await order("clear");
  assert.equal(await circled(window), null);
});

const age = (number: number | null) => markToAsk({ number, question: "How old is papa?", language: "English" });
/** The page can't look inside, and neither can a test. So it is used like a person would: with the keyboard and the mouse. */
const askAgain = async ({ surface }: Window, number: number | null) => surface.ask!(age(number));

test("a question comes up on the page with a field for the answer, and the page can neither look into it nor start its own shortcuts", async () => {
  for (const path of ["/ages", "/strict/ages"]) {
    const window = await open(path);
    assert.equal(await askAgain(window, 2), null, "nobody has answered yet");
    await window.page.keyboard.type("he is 58");
    assert.equal(await askAgain(window, 2), null, "only Enter or the button sends it");
    assert.equal(await window.page.evaluate(() => document.querySelector("kitefall-circle")?.shadowRoot), null);
    await window.page.keyboard.press("Enter");
    assert.equal(await askAgain(window, 2), "he is 58");
    assert.equal(await window.page.title(), "Page", "Enter sends nothing on the page itself");
    assert.equal(await window.page.evaluate(() => (globalThis as { heard?: string }).heard ?? ""), "", path);
    await window.surface.circle(null);
    assert.equal(await window.page.locator("kitefall-circle").count(), 0);
  }
});

test("a question about no single field stands at the bottom, and its button sends the answer", async () => {
  const window = await open("/plain");
  assert.equal(await askAgain(window, null), null);
  const { width, height } = await window.page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const press = () => window.page.mouse.click(width / 2 - 120, height - 48 - 28);
  await press();
  assert.equal(await askAgain(window, null), null, "an empty answer isn't sent");
  await window.page.keyboard.type("58");
  await press();
  assert.equal(await askAgain(window, null), "58");
  await window.surface.circle(null);
});

test("an answer typed into the page's own field counts as well, but not what was there before", async () => {
  const window = await open("/ages");
  assert.equal(await askAgain(window, 1), null, "the name was there already");
  await window.surface.circle(null);
  assert.equal(await askAgain(window, 2), null);
  await window.page.locator("[name=age]").fill("58");
  assert.equal(await askAgain(window, 2), null, "they may still be typing");
  await window.page.locator("[name=who]").focus();
  assert.equal(await askAgain(window, 2), "58");
  await window.surface.circle(null);
});

/** Tab goes on to our buttons after everything on the page. */
async function tabTo({ page }: Window, times: number) {
  await page.evaluate(() => { const last = [...document.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea")].at(-1); last?.focus(); });
  for (let at = 0; at < times; at += 1) await page.keyboard.press("Tab");
}

test("yes or no is asked right next to the button, and the page can't answer it", async () => {
  for (const [tabs, said] of [[1, "yes"], [2, "no"]] as const) {
    const window = await open("/ages");
    const mark = markToApprove({ number: 1, what: "Submit the form with “Save”", detail: "Age: 58", from: window.page.url(), language: "English" });
    assert.equal(mark.words.other, "Submit the form with “Save”?\nAge: 58");
    // The clock stands still, so a slow computer changes nothing.
    await window.page.evaluate(() => { const now = Date.now(); Object.assign(globalThis, { clock: Date.now }); Date.now = () => now; });
    assert.equal(await window.surface.ask!(mark), null);
    assert.equal(await window.page.evaluate(() => document.querySelector("kitefall-circle")?.shadowRoot), null);
    await tabTo(window, tabs);
    await window.page.keyboard.press("Enter");
    assert.equal(await window.surface.ask!(mark), null, "a press in the very first moment was meant for the page");
    await window.page.evaluate(() => { const { clock } = globalThis as unknown as { clock: () => number }; Date.now = () => clock() + 600; });
    await window.page.keyboard.press("Enter");
    assert.equal(await window.surface.ask!(mark), said);
    await window.surface.circle(null);
  }
});

test("a choice is one press, and something else can still be typed", async () => {
  const window = await open("/plain");
  const mark = markToAsk({ number: null, question: "3A is full. Which one?", choices: ["Night Mail, 21 January, RAC 36", "Coast Express, 20 January, waiting list 5"], language: "English" });
  assert.equal(await window.surface.ask!(mark), null);
  await window.page.waitForTimeout(600);
  await window.page.keyboard.press("Shift+Tab");
  await window.page.keyboard.press("Enter");
  assert.equal(await window.surface.ask!(mark), "Coast Express, 20 January, waiting list 5");
  await window.surface.circle(null);
  assert.equal(await window.surface.ask!(mark), null);
  await window.page.keyboard.type("neither");
  await window.page.keyboard.press("Enter");
  assert.equal(await window.surface.ask!(mark), "neither");
  await window.surface.circle(null);
});

test("the user can also press the circled button, or leave the page, and nobody is asked any more", async () => {
  const pressed = await open("/plain");
  const mark = markToApprove({ number: 1, what: "Press “Go on”", from: pressed.page.url(), language: "English" });
  assert.equal(await pressed.surface.ask!(mark), null);
  await pressed.page.evaluate(() => document.querySelector<HTMLElement>("[data-kitefall='1']")?.click());
  assert.equal(await pressed.surface.ask!(mark), null, "a page can press its own buttons, and that is no answer");
  await pressed.page.evaluate(() => addEventListener("click", (event) => event.preventDefault()));
  await pressed.page.locator("[data-kitefall='1']").click();
  assert.equal(await pressed.surface.ask!(mark), THEIRS);
  await pressed.surface.circle(null);
  const left = await open("/plain");
  assert.equal(await left.surface.ask!(mark), null);
  await left.page.goto(new URL("/ages", left.page.url()).href);
  await left.surface.ask!(mark);
  await left.page.waitForTimeout(1200);
  assert.equal(await left.surface.ask!(mark), THEIRS);
  await left.surface.circle(null);
});
