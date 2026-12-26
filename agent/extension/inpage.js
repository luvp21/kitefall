// Runs inside web pages, both in the agent's own Chrome windows and in a tab handed over through the extension.
// Each function is sent to the page on its own, so none of them can use anything defined outside itself.
// Chrome drops errors thrown inside a page, so actions return what went wrong instead, or nothing if it worked.

/** @typedef {{ tag: string, type: string, label: string, form: { isSearch: boolean, fields: number, empty?: string[], written?: number } | null }} ElementFacts */

/** Describes the page in words and numbers every element the agent can use. */
export function readPageIn() {
  const MAX_ELEMENTS = 130;
  const MAX_TEXT = 9000;
  document.querySelectorAll("[data-kitefall]").forEach((element) => element.removeAttribute("data-kitefall"));
  /** @type {string[]} */
  const lines = [];
  const usable = "a[href],button,input,select,textarea,[role=button],[role=link],[role=combobox],[role=option],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[contenteditable=true]";
  for (const element of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(usable))) {
    if (lines.length >= MAX_ELEMENTS) break;
    const box = element.getBoundingClientRect();
    const isNear = box.bottom > 0 && box.top < innerHeight * 3 && box.width > 0 && box.height > 0;
    if (!isNear || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || element.matches(":disabled")) continue;
    const field = /** @type {HTMLInputElement} */ (element);
    const label = (field.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || field.placeholder || field.name || element.title || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (!label && element.tagName === "A") continue;
    const number = lines.length + 1;
    element.dataset.kitefall = String(number);
    let state = "";
    if (field.type === "checkbox" || field.type === "radio") state = field.checked ? "(ticked)" : "(not ticked)";
    else if (element instanceof HTMLSelectElement) state = `(chosen: "${element.selectedOptions[0]?.label ?? ""}", options: ${[...element.options].slice(0, 40).map((option) => option.label).join(" | ")})`;
    else if (field.type === "password") state = "(private)";
    else if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") state = `(has: "${field.value.slice(0, 200)}")`;
    else if (element instanceof HTMLAnchorElement && label.length > 15 && element.href.startsWith("http")) state = `→ ${element.href.split("/ref=")[0].slice(0, 160)}`;
    lines.push(`[${number}] ${element.getAttribute("role") ?? element.tagName.toLowerCase()} ${label} ${state}`.trimEnd());
  }
  const main = /** @type {HTMLElement} */ (document.querySelector("main,[role=main]") ?? document.body);
  const text = main.innerText.replace(/\n\s*\n+/g, "\n");
  const start = scrollY > 0 ? Math.floor((scrollY / document.documentElement.scrollHeight) * text.length) : 0;
  return `URL: ${location.href}\nTitle: ${document.title}\n\nThings you can use:\n${lines.join("\n")}\n\nText from here on${start ? " (scrolled)" : ""}:\n${text.slice(start, start + MAX_TEXT)}`;
}

/** A check only a person can do that is still open: a whole page of it, a box to tick, or letters to type. Kitefall never tries to solve one. @returns {"page" | "box" | "letters" | null} */
export function robotCheckIn() {
  const FEWEST_LETTERS = 4;
  const isShown = (/** @type {Element | null | undefined} */ element, width = 40, height = 14) => {
    const box = element?.getBoundingClientRect();
    return Boolean(element && box && box.width >= width && box.height >= height && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  };
  if (/^(just a moment|attention required|verify(ing)? you are human)/i.test(document.title) && document.querySelector("#challenge-form,#challenge-running,#challenge-stage,script[src*='challenge-platform'],[name=cf-turnstile-response]")) return "page";
  const answer = /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("[name=g-recaptcha-response],[name=h-captcha-response],[name=cf-turnstile-response]"));
  const isPassed = answer.length > 0 && [...answer].every(({ value }) => value !== "");
  const frames = /** @type {HTMLIFrameElement[]} */ ([...document.querySelectorAll("iframe[src*='/recaptcha/'],iframe[src*='hcaptcha.com'],iframe[src*='challenges.cloudflare.com']")]);
  const hasBox = frames.some((frame) => !frame.src.includes("size=invisible") && isShown(frame, 200, 50)) || isShown(document.querySelector(".cf-turnstile"), 200, 50);
  if (hasBox && !isPassed) return "box";
  for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("input:not([type=hidden],[type=submit],[type=button],[type=checkbox],[type=radio])"))) {
    const names = [field.name, field.id, field.placeholder, field.getAttribute("aria-label"), field.labels?.[0]?.innerText].join(" ");
    if (/captcha|(characters|letters|text|code|digits)\b.{0,20}\b(image|picture|shown|above|below)\b/i.test(names) && field.value.trim().length < FEWEST_LETTERS && isShown(field)) return "letters";
  }
  return null;
}

/** @param {number} number @returns {ElementFacts | null} */
export function factsIn(number) {
  const element = /** @type {HTMLInputElement | null} */ (document.querySelector(`[data-kitefall="${Number(number)}"]`));
  if (!element) return null;
  const form = element.form ?? element.closest("form");
  const fields = form ? [...form.elements].filter((item) => item.matches("input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset]),select,textarea")) : [];
  const isSearch = Boolean(form && (form.matches("[role=search]") || form.querySelector("input[type=search],input[name=q],[role=searchbox]")) && fields.length <= 4 && !form.querySelector("textarea,input[type=password],input[type=email],input[type=tel]"));
  const role = element.getAttribute("role");
  const MAX_EMPTY = 20;
  const empty = fields.map((item) => /** @type {HTMLInputElement} */ (item)).filter((item) => /^(text|email|tel|textarea)$/.test(item.type) && !item.value.trim() && !item.disabled && item.checkVisibility())
    .map((item) => (item.labels?.[0]?.innerText || item.getAttribute("aria-label") || item.placeholder || item.name || "").replace(/\s+/g, " ").trim().slice(0, 100)).filter(Boolean).slice(0, MAX_EMPTY);
  const written = fields.filter((item) => item.matches("textarea,input:not([type=checkbox],[type=radio],[type=number],[type=range])") && /** @type {HTMLInputElement} */ (item).value.trim()).length;
  return {
    tag: role === "button" ? "button" : element.tagName.toLowerCase(),
    type: role === "checkbox" ? "checkbox" : (element.type ?? ""),
    label: (element.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || (element.type === "submit" ? element.value : "") || element.placeholder || element.name || "").replace(/\s+/g, " ").trim().slice(0, 100),
    form: form ? { isSearch, fields: fields.length, empty, written } : null,
  };
}

/** Moves a small kite to the element, so anyone watching can follow along. @param {number} number @returns {Promise<string | void>} */
export async function pointIn(number) {
  const element = document.querySelector(`[data-kitefall="${Number(number)}"]`);
  if (!element) return "There is no element with that number now";
  element.scrollIntoView({ block: "center" });
  let host = /** @type {HTMLElement | null} */ (document.querySelector("kitefall-cursor"));
  if (!host) {
    host = document.createElement("kitefall-cursor");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const inside = host.attachShadow({ mode: "open" });
    inside.innerHTML = `<style>
      i,svg{position:absolute;left:0;top:0;transition:transform .34s cubic-bezier(.3,.8,.3,1),width .34s,height .34s}
      i{border:2px solid #d63f12;border-radius:8px;box-shadow:0 0 0 3px rgb(214 63 18/.22)}
      svg{width:36px;height:36px;filter:drop-shadow(0 3px 4px rgb(16 32 56/.35))}
      @media (prefers-reduced-motion:reduce){i,svg{transition:none}}
    </style><i></i><svg viewBox="0 0 24 24"><path d="M2 2l12.5 3.2 6.5 15.8-15.8-6.5z" fill="#d63f12" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M2 2l19 19M14.5 5.2l-9.3 9.3" fill="none" stroke="#fff" stroke-opacity=".7"/></svg>`;
    document.documentElement.append(host);
  }
  const box = element.getBoundingClientRect();
  const ring = /** @type {HTMLElement} */ (host.shadowRoot?.querySelector("i"));
  const arrow = /** @type {SVGElement} */ (host.shadowRoot?.querySelector("svg"));
  ring.style.width = `${box.width + 4}px`;
  ring.style.height = `${box.height + 4}px`;
  ring.style.transform = `translate(${box.left - 5}px, ${box.top - 5}px)`;
  arrow.style.transform = `translate(${box.left + Math.min(box.width / 2, 160)}px, ${box.top + box.height / 2}px)`;
  await new Promise((done) => setTimeout(done, 360));
}

export function clearCursorIn() {
  document.querySelector("kitefall-cursor")?.remove();
}

/** @param {number} number @param {string} text @returns {string | void} */
export function fillIn(number, text) {
  const element = /** @type {HTMLInputElement | null} */ (document.querySelector(`[data-kitefall="${Number(number)}"]`));
  if (!element) return "There is no element with that number now";
  // Setting the text of a checkbox or button works silently, and would send something nobody can see on the page.
  const takesText = element.isContentEditable || element instanceof HTMLTextAreaElement
    || (element instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "reset", "image", "file", "hidden", "range", "color"].includes(element.type));
  if (!takesText) return "That is not a text field. Click it instead";
  element.focus();
  if (element.isContentEditable) {
    getSelection()?.selectAllChildren(element);
    document.execCommand("insertText", false, text);
    return;
  }
  if (element.type === "password") return "That field is private";
  // Frameworks such as React only notice a change made through the browser's own setter.
  const kind = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(element, text);
  element.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  if (element.value !== text) return `The field now has "${element.value.slice(0, 80)}" instead`;
}

/** @param {number} number @param {string} option @returns {string | void} */
export function chooseIn(number, option) {
  const element = document.querySelector(`[data-kitefall="${Number(number)}"]`);
  if (!(element instanceof HTMLSelectElement)) return "That is not a dropdown";
  const match = [...element.options].find(({ label }) => label.trim() === option.trim());
  if (!match) return "That option isn't in the list";
  element.value = match.value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Clicks or presses Enter, but only if it is still the element that was checked. @param {number} number @param {"click" | "enter"} action @param {string} expected @returns {string | void} */
export function pressIn(number, action, expected) {
  const element = /** @type {HTMLInputElement | null} */ (document.querySelector(`[data-kitefall="${Number(number)}"]`));
  if (!element) return "There is no element with that number now";
  const label = (element.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || (element.type === "submit" ? element.value : "") || element.placeholder || element.name || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (label !== expected) return "The page changed. Look at it again";
  element.focus();
  if (action === "click") { element.click(); return; }
  const key = { key: "Enter", code: "Enter", keyCode: 13, bubbles: true, cancelable: true };
  const isHandled = !element.dispatchEvent(new KeyboardEvent("keydown", key));
  element.dispatchEvent(new KeyboardEvent("keyup", key));
  if (!isHandled && element.form && element.tagName === "INPUT") element.form.requestSubmit();
}

/** For the next moment, no form on this page can be sent. Runs in the page's own world so it also catches scripts. */
export function holdFormsIn() {
  const HOLD_MS = 1500;
  const { submit } = HTMLFormElement.prototype;
  const mark = () => document.documentElement.setAttribute("data-kitefall-held", "");
  const hold = (/** @type {Event} */ event) => { event.preventDefault(); event.stopImmediatePropagation(); mark(); };
  document.documentElement.removeAttribute("data-kitefall-held");
  addEventListener("submit", hold, true);
  HTMLFormElement.prototype.submit = mark;
  setTimeout(() => { removeEventListener("submit", hold, true); HTMLFormElement.prototype.submit = submit; }, HOLD_MS);
}

/** Was a form held back since the last check? */
export function wasHeldIn() {
  const wasHeld = document.documentElement.hasAttribute("data-kitefall-held");
  document.documentElement.removeAttribute("data-kitefall-held");
  return wasHeld;
}

export function scrollIn() {
  scrollBy({ top: innerHeight * 0.85 });
}
