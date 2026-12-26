// "Show it once": notes what the user does on one page, and finds the same places again for the next row.
// Like in inpage.js, each function is sent to the page on its own, so none of them can use anything defined outside itself.

/** @typedef {{ tag: string, type: string, role: string, label: string, name: string, nth: number }} Target */
/** @typedef {{ kind: "fill" | "choose" | "pick" | "tick" | "press" | "enter" | "private", target: Target, value: string, options: string[], url: string, isUntouched: boolean }} ShownStep */

/** Starts noting. What is in a private field is never read. @param {string} privateWords */
export function watchIn(privateWords) {
  const page = /** @type {{ kitefallStop?: () => void }} */ (/** @type {unknown} */ (globalThis));
  if (page.kitefallStop) return;
  const PRESSABLE = "button,input[type=submit],input[type=button],input[type=image],a[href],summary,[role=button],[role=link],[role=option],[role=radio],[role=checkbox],[role=menuitem],[role=tab]";
  const NOTICES = "[role=alert],[role=status],[aria-live=polite],[aria-live=assertive],.alert,.toast,.error,.success,.notice";
  const MAX_OPTIONS = 200;
  const isPrivate = new RegExp(privateWords, "i");
  const plain = (/** @type {string | null | undefined} */ text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  // A label around a dropdown has every option of it in its text.
  const ownText = (/** @type {Element | undefined} */ label) => {
    const copy = /** @type {Element | undefined} */ (label?.cloneNode(true));
    copy?.querySelectorAll("select,textarea,button,input,script,style").forEach((inner) => inner.remove());
    return plain(copy?.textContent);
  };
  const labelOf = (/** @type {Element} */ element) => {
    const field = /** @type {HTMLInputElement} */ (element);
    const named = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => (id ? document.getElementById(id)?.innerText : "")).join(" ");
    const isButton = ["submit", "button"].includes(field.type) && element.tagName === "INPUT";
    return plain(ownText(field.labels?.[0]) || element.getAttribute("aria-label") || named.trim() || (element.tagName === "SELECT" ? "" : field.innerText) || (isButton ? field.value : "") || field.placeholder || field.name || field.title);
  };
  /** @returns {Target} */
  const targetOf = (/** @type {Element} */ element, label = labelOf(element)) => {
    const field = /** @type {HTMLInputElement} */ (element);
    const same = [...document.querySelectorAll(element.tagName)].filter((other) => labelOf(other) === label && /** @type {HTMLInputElement} */ (other).type === field.type && other.getAttribute("role") === element.getAttribute("role"));
    return { tag: element.tagName.toLowerCase(), type: field.type ?? "", role: element.getAttribute("role") ?? "", label, name: field.name ?? "", nth: Math.max(0, same.indexOf(element)) };
  };
  // In Kitefall's own windows there is no extension, and the notes go straight to Kitefall. The page can't see this name.
  const tell = /** @type {{ kitefallNote?: (note: string) => void }} */ (/** @type {unknown} */ (globalThis)).kitefallNote;
  const send = (/** @type {object} */ message) => (tell ? tell(JSON.stringify(message)) : void /** @type {any} */ (globalThis).chrome.runtime.sendMessage({ kitefall: message }).catch(() => { /* The side panel was closed. */ }));
  // How long one row takes the user counts from their first touch, not from the first field they finish.
  const onBegin = (/** @type {Event} */ event) => { if (event.isTrusted) { stopBegin(); send({ began: true }); } };
  const stopBegin = () => { removeEventListener("keydown", onBegin, true); removeEventListener("pointerdown", onBegin, true); };
  let lastPress = 0;
  let isUntouched = false;
  const note = (/** @type {ShownStep["kind"]} */ kind, /** @type {Target} */ target, value = "", /** @type {string[]} */ options = []) => {
    if (kind === "press") lastPress = Date.now();
    send({ step: { kind, target, value, options: options.slice(0, MAX_OPTIONS), url: location.href, isUntouched } });
  };

  const FIELDS = "input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset]),textarea,select";
  const stateOf = (/** @type {HTMLInputElement} */ field) => (field.type === "password" || field.type === "file" ? String(field.value !== "") : `${field.checked === true} ${field.value}`);
  /** What was in each field when it first came up, and after the user last touched it. @type {WeakMap<Element, string>} */
  const known = new WeakMap();
  const noteField = (/** @type {HTMLInputElement} */ field) => {
    known.set(field, stateOf(field));
    if (!isUntouched) touched.add(field);
    const target = targetOf(field);
    if (field.type === "password" || field.type === "file" || isPrivate.test(`${target.label} ${target.name}`)) { note("private", target); return; }
    if (field.type === "checkbox") { note("tick", target, field.checked ? "yes" : "no"); return; }
    if (field.type === "radio") {
      const group = [...document.querySelectorAll("input[type=radio]")].filter((other) => /** @type {HTMLInputElement} */ (other).name === field.name && /** @type {HTMLInputElement} */ (other).form === field.form);
      const legend = plain(/** @type {HTMLElement | null} */ (field.closest("fieldset")?.querySelector("legend"))?.innerText);
      note("pick", { ...target, label: legend || field.name, nth: 0 }, target.label, group.map(labelOf));
      return;
    }
    if (field.tagName === "SELECT") {
      const list = /** @type {HTMLSelectElement} */ (/** @type {unknown} */ (field));
      note("choose", target, plain(list.selectedOptions[0]?.label), [...list.options].map(({ label }) => plain(label)).filter(Boolean));
      return;
    }
    note("fill", target, field.value.slice(0, 2000));
  };
  const onChange = (/** @type {Event} */ event) => {
    const field = event.composedPath()[0];
    if (event.isTrusted && field instanceof HTMLElement && field.matches(FIELDS)) noteField(/** @type {HTMLInputElement} */ (field));
  };
  const touched = new WeakSet();
  /**
   * Calendars and autofill put things into fields without a word, so everything that is different counts when the form is sent.
   * Fields that were left alone go along as well: a box that stays empty for this row may need a tick for the next one.
   */
  const catchUp = (/** @type {Element} */ from) => {
    const form = from.closest("form") ?? document;
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll(FIELDS))) {
      const isOtherRadio = field.type === "radio" && !field.checked;
      if (isOtherRadio || !field.checkVisibility()) continue;
      const isChanged = known.has(field) && known.get(field) !== stateOf(field);
      isUntouched = !isChanged && !touched.has(field);
      if (isChanged || isUntouched) noteField(field);
      isUntouched = false;
    }
  };
  const onClick = (/** @type {Event} */ event) => {
    const from = event.composedPath()[0];
    const element = from instanceof Element ? from.closest(PRESSABLE) : null;
    if (!event.isTrusted || !element) return;
    catchUp(element);
    note("press", targetOf(element));
  };
  const onSubmit = (/** @type {Event} */ event) => {
    // A press on the button was noted already. This is for Enter in a field.
    const field = document.activeElement;
    if (event.isTrusted && Date.now() - lastPress > 800 && field?.matches("input")) { catchUp(field); note("enter", targetOf(field)); }
  };

  // What the page says after a press shows later whether another row went through as well.
  const told = new Set();
  const listen = () => {
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll(FIELDS))) if (!known.has(field)) known.set(field, stateOf(field));
    for (const notice of document.querySelectorAll(NOTICES)) {
      const text = plain(/** @type {HTMLElement} */ (notice).innerText);
      if (!text || told.has(text) || !notice.checkVisibility()) continue;
      told.add(text);
      send({ saw: text });
    }
  };
  const sign = document.createElement("kitefall-watching");
  sign.setAttribute("aria-hidden", "true");
  sign.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;box-shadow:inset 0 0 0 3px #d63f12";
  document.documentElement.append(sign);
  addEventListener("keydown", onBegin, true);
  addEventListener("pointerdown", onBegin, true);
  addEventListener("change", onChange, true);
  addEventListener("click", onClick, true);
  addEventListener("submit", onSubmit, true);
  const timer = setInterval(listen, 250);
  listen();
  page.kitefallStop = () => {
    stopBegin();
    removeEventListener("change", onChange, true);
    removeEventListener("click", onClick, true);
    removeEventListener("submit", onSubmit, true);
    clearInterval(timer);
    sign.remove();
    delete page.kitefallStop;
  };
}

export function stopWatchingIn() {
  /** @type {{ kitefallStop?: () => void }} */ (/** @type {unknown} */ (globalThis)).kitefallStop?.();
}

/** Finds a place again and gives it the number 1, so it can be filled and pressed like any other. @param {Target} target @returns {{ value: string, isTicked: boolean, options: string[] } | null} */
export function findIn(target) {
  const plain = (/** @type {string | null | undefined} */ text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  // A label around a dropdown has every option of it in its text.
  const ownText = (/** @type {Element | undefined} */ label) => {
    const copy = /** @type {Element | undefined} */ (label?.cloneNode(true));
    copy?.querySelectorAll("select,textarea,button,input,script,style").forEach((inner) => inner.remove());
    return plain(copy?.textContent);
  };
  const labelOf = (/** @type {Element} */ element) => {
    const field = /** @type {HTMLInputElement} */ (element);
    const named = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => (id ? document.getElementById(id)?.innerText : "")).join(" ");
    const isButton = ["submit", "button"].includes(field.type) && element.tagName === "INPUT";
    return plain(ownText(field.labels?.[0]) || element.getAttribute("aria-label") || named.trim() || (element.tagName === "SELECT" ? "" : field.innerText) || (isButton ? field.value : "") || field.placeholder || field.name || field.title);
  };
  const isUsable = (/** @type {Element} */ element) => element.checkVisibility({ visibilityProperty: true }) && !element.matches(":disabled");
  // The box around a single entry has the same words as the entry, so its role has to fit too.
  const all = [...document.querySelectorAll(target.tag)].filter((element) => (/** @type {HTMLInputElement} */ (element).type ?? "") === target.type && (element.getAttribute("role") ?? "") === target.role);
  const named = all.filter((element) => labelOf(element) === target.label);
  // Radio buttons share a name, and their label is the answer itself.
  const found = target.type === "radio" && target.name ? named.find((element) => /** @type {HTMLInputElement} */ (element).name === target.name)
    : named[target.nth] ?? named[0] ?? (target.name && !target.role ? all.find((element) => /** @type {HTMLInputElement} */ (element).name === target.name) : undefined);
  if (!found || !isUsable(found)) return null;
  document.querySelectorAll("[data-kitefall]").forEach((element) => element.removeAttribute("data-kitefall"));
  /** @type {HTMLElement} */ (found).dataset.kitefall = "1";
  const field = /** @type {HTMLInputElement} */ (found);
  return { value: String(field.value ?? ""), isTicked: field.checked === true, options: found instanceof HTMLSelectElement ? [...found.options].map(({ label }) => label.trim()).filter(Boolean) : [] };
}

/** What the page looks like now, to tell whether a row ended the way the first one did. @returns {{ path: string, page: number, typed: number, notices: string[], invalid: string }} */
export function stateIn() {
  const plain = (/** @type {string | null | undefined} */ text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const notices = [...document.querySelectorAll("[role=alert],[role=status],[aria-live=polite],[aria-live=assertive],.alert,.toast,.error,.success,.notice")]
    .filter((notice) => notice.checkVisibility()).map((notice) => plain(/** @type {HTMLElement} */ (notice).innerText)).filter(Boolean);
  // An empty form that waits for the next one is "invalid" too, so only a field the page complains about counts.
  const wrong = /** @type {HTMLInputElement | null} */ (document.querySelector("input:user-invalid,select:user-invalid,textarea:user-invalid,[aria-invalid=true]"));
  const typed = [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("input:not([type=hidden],[type=checkbox],[type=radio],[type=submit],[type=button],[type=image],[type=reset]),textarea"))].filter(({ value }) => value.trim()).length;
  // A label around a dropdown has every option of it in its text.
  const ownText = (/** @type {Element | undefined} */ label) => {
    const copy = /** @type {Element | undefined} */ (label?.cloneNode(true));
    copy?.querySelectorAll("select,textarea,button,input,script,style").forEach((inner) => inner.remove());
    return plain(copy?.textContent);
  };
  return { path: location.pathname, page: performance.timeOrigin, typed, notices: [...new Set(notices)].slice(0, 5), invalid: wrong ? plain(`${ownText(wrong.labels?.[0]) || wrong.name || "A field"}: ${wrong.validationMessage || "not accepted"}`) : "" };
}
