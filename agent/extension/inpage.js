// Runs inside web pages, both in the agent's own Chrome windows and in a tab handed over through the extension.
// Each function is sent to the page on its own, so none of them can use anything defined outside itself.
// Chrome drops errors thrown inside a page, so actions return what went wrong instead, or nothing if it worked.

/** @typedef {{ tag: string, type: string, label: string, alike?: string[], asks?: string, isTicked?: boolean, isOff?: boolean, suggests?: boolean, part?: string, upload?: { takes: string, says: string, isMany: boolean }, form: { isSearch: boolean, fields: number, empty?: string[], written?: number, submit?: string, about?: string, asks?: string[] } | null }} ElementFacts */

/** Describes the page in words and numbers every element the agent can use. What is in a private field is left out, as the user may have just typed it there. @param {string} privateWords */
export function readPageIn(privateWords) {
  const FEWEST_BOXES = 4;
  const isPrivate = new RegExp(privateWords, "i");
  // One little box for each digit of a code. They rarely have a name.
  const hasCodeBoxes = document.querySelectorAll("input[maxlength='1']").length >= FEWEST_BOXES;
  const MAX_ELEMENTS = 130;
  const MAX_TEXT = 9000;
  document.querySelectorAll("[data-kitefall]").forEach((element) => { element.removeAttribute("data-kitefall"); element.removeAttribute("data-kitefall-asks"); element.removeAttribute("data-kitefall-box"); });
  document.querySelectorAll("[data-kitefall-for]").forEach((element) => { element.removeAttribute("data-kitefall-for"); });
  const SCREENS_BACK = 3;
  const MOST_STEPS_UP = 7;
  const inOneLine = (/** @type {string} */ words) => words.replace(/\s+/g, " ").trim();
  /** The question an answer such as "Yes" belongs to. Without it nobody can tell four pairs of Yes and No apart. @param {HTMLInputElement} field */
  const askedBy = (field) => {
    const isSelect = field.tagName === "SELECT";
    if (isSelect ? Boolean(field.labels?.length || field.getAttribute("aria-label")) : !field.matches("[type=radio],[type=checkbox]")) return "";
    const group = isSelect ? [field] : [...(field.form ?? document).querySelectorAll("input")].filter((item) => item.type === field.type && item.name === field.name);
    if (!isSelect && (group.length < 2 || !field.name)) return "";
    const legend = field.closest("fieldset")?.querySelector("legend");
    if (legend) return inOneLine(legend.innerText).slice(0, 120);
    const own = new Set(group.flatMap((item) => (isSelect ? item.innerText.split("\n") : [item.labels?.[0]?.innerText ?? ""])).map(inOneLine));
    for (let around = field.parentElement, steps = 0; around && steps < MOST_STEPS_UP; around = around.parentElement, steps += 1) {
      // Past its own group, the words belong to the next question.
      if ([...around.querySelectorAll("input:not([type=hidden]),select,textarea")].some((item) => !group.includes(/** @type {HTMLInputElement} */ (item)))) return "";
      const words = inOneLine(around.innerText.split("\n").filter((line) => !own.has(inOneLine(line))).join(" "));
      if (words && group.every((item) => around.contains(item))) return words.slice(0, 120);
    }
    return "";
  };
  const isVisible = (/** @type {Element | null | undefined} */ element) => { const box = element?.getBoundingClientRect(); return Boolean(element && box && box.width > 0 && box.height > 0 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })); };
  /** Words that every upload box has, and that say nothing about what goes in it. */
  const SAYS_UPLOAD = /^((please|choose|select|browse|upload|add|attach|drag|drop|click|tap|change|replace|remove|no|or|and|to|a|an|the|your|here|from|computer|device|pc|gallery|files?|images?|documents?|chosen|selected|size|max|new|it|this)\b[\s.,…:*+]*)+$/i;
  const [LONGEST_HINT, HIGHEST_HINT] = [600, 700];
  /**
   * An upload box, with what is asked for and what is allowed there. Most websites hide the real one behind a button or an area of their own,
   * so `place` is what the user sees of it.
   * @param {HTMLInputElement} field
   */
  const uploadOf = (field) => {
    const linesOf = (/** @type {string} */ words) => words.split(/[\n\t]+/).map(inOneLine).filter(Boolean);
    const isOther = (/** @type {Element} */ item) => item !== field && item.matches("input:not([type=hidden],[type=submit],[type=button],[type=reset],[type=image]),select,textarea");
    let group = null;
    for (let around = field.parentElement, steps = 0; around && steps < MOST_STEPS_UP && !around.matches("body,main"); around = around.parentElement, steps += 1) {
      if ([...around.querySelectorAll("input,select,textarea")].some(isOther) || around.innerText.length > LONGEST_HINT || around.getBoundingClientRect().height > HIGHEST_HINT) break;
      if (isVisible(around) && around.innerText.trim()) group = around;
    }
    // Without a group of its own, the words right before it are about it.
    let before = "";
    for (let item = /** @type {Node | null} */ (field.previousSibling); !group && item && !(item instanceof Element && (isOther(item) || item.querySelector("input,select,textarea"))); item = item.previousSibling) before = `${item instanceof HTMLElement ? item.innerText : item.textContent}\n${before}`;
    const label = [...(field.labels ?? [])].find((item) => item.innerText.trim());
    const pressed = field.dataset.kitefallPressed ?? "";
    const about = (field.getAttribute("aria-describedby") ?? "").split(" ").map((id) => (id && document.getElementById(id)?.innerText) || "").join("\n");
    const lines = [...linesOf(label?.innerText ?? ""), field.getAttribute("aria-label") ?? "", ...linesOf(group?.innerText ?? ""), ...linesOf(before), pressed].map(inOneLine).filter(Boolean);
    const place = [field, label, group?.querySelector("button,[role=button],label"), group].find(isVisible);
    if (!place && !field.dataset.kitefallPressed) return null;
    const name = lines.find((line) => !SAYS_UPLOAD.test(line)) ?? (field.title || lines[0] || field.name || "file");
    return { place: /** @type {HTMLElement | undefined} */ (place), name: name.slice(0, 100), says: inOneLine([...new Set([...lines, ...linesOf(about)].map((line) => line.replace(name, "").trim()))].filter(Boolean).join(", ")).slice(0, 300) };
  };
  // Some fields only take one of their suggestions and say so nowhere. Then the empty list for them waits right next to the field.
  const hasOwnList = (/** @type {HTMLElement} */ field) => field.matches("input:not([type]),input[type=text]") && [...(field.closest("label") ?? field.parentElement)?.querySelectorAll("div,ul") ?? []].some((list) =>
    /dropdown|autocomplete|typeahead|suggestion/i.test(list.className) && !list.contains(field) && !list.querySelector("input,select,button,a") && !isVisible(list));
  /** @type {{ element: HTMLElement, label: string, line: string }[]} */
  const found = [];
  const usable = "a[href],button,input,select,textarea,[role=button],[role=link],[role=combobox],[role=option],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[contenteditable=true]";
  for (const element of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(usable))) {
    if (found.length >= MAX_ELEMENTS) break;
    if (element.matches("input[type=file]")) {
      const upload = /** @type {HTMLInputElement} */ (element);
      const seen = upload.disabled ? null : uploadOf(upload);
      const at = seen?.place?.getBoundingClientRect();
      if (!seen || (at && (at.top >= innerHeight * 3 || at.bottom <= -innerHeight * SCREENS_BACK))) continue;
      const number = String(found.length + 1);
      Object.assign(element.dataset, { kitefall: number, kitefallUpload: seen.name, kitefallSays: seen.says });
      if (seen.place) seen.place.dataset.kitefallFor = number;
      const holds = [...upload.files ?? []].map((file) => file.name).join(", ");
      found.push({ element, label: seen.name, line: `[${number}] upload ${seen.name} (has: "${holds}")${upload.accept ? ` (takes: ${upload.accept.slice(0, 200)})` : ""}${upload.multiple ? " (several files)" : ""}${seen.says ? ` (says: ${seen.says})` : ""}` });
      continue;
    }
    const box = element.getBoundingClientRect();
    // A field that was scrolled past can still be filled in. A link up there is only in the way.
    const isBehind = box.bottom > -innerHeight * SCREENS_BACK && element.matches("input,select,textarea");
    const isNear = (box.bottom > 0 || isBehind) && box.top < innerHeight * 3 && box.width > 0 && box.height > 0;
    if (!isNear || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || element.matches(":disabled")) continue;
    const field = /** @type {HTMLInputElement} */ (element);
    // An old kind of button has its words in its value, and one with a picture has them in its alt text.
    const isButton = element.matches("input[type=submit],input[type=button],input[type=reset],input[type=image]");
    const label = (field.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || (isButton && field.type !== "image" ? field.value : element.getAttribute("alt")) || field.placeholder || field.name || element.title || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (!label && element.tagName === "A") continue;
    const number = found.length + 1;
    element.dataset.kitefall = String(number);
    let state = "";
    if (field.type === "checkbox" || field.type === "radio") state = field.checked ? "(ticked)" : "(not ticked)";
    else if (element instanceof HTMLSelectElement) state = `(chosen: "${element.selectedOptions[0]?.label ?? ""}", options: ${[...element.options].slice(0, 40).map((option) => option.label).join(" | ")})`;
    else if (element.tagName === "INPUT" && (field.type === "password" || isPrivate.test(label) || /^(one-time-code|cc-|(current|new)-password)/.test(field.autocomplete) || (hasCodeBoxes && field.maxLength === 1))) state = field.value ? "(private, filled in)" : "(private, empty)";
    else if (!isButton && (element.tagName === "INPUT" || element.tagName === "TEXTAREA")) state = `(has: "${field.value.slice(0, 200)}")`;
    else if (element instanceof HTMLAnchorElement && label.length > 15 && element.href.startsWith("http")) state = `→ ${element.href.split("/ref=")[0].slice(0, 160)}`;
    const asks = askedBy(field);
    if (asks) element.dataset.kitefallAsks = asks;
    if (hasOwnList(element)) element.dataset.kitefallList = "yes";
    found.push({ element, label, line: `[${number}] ${element.getAttribute("role") ?? (isButton ? "button" : element.tagName.toLowerCase())} ${label} ${state}${asks ? ` (answers: ${asks})` : ""}`.trimEnd() });
  }
  // Many pages draw their suggestions as plain text over the page, and only take what was picked there. So look at what lies right under the field that was typed in.
  const LINE_STEP = 9;
  const LOWEST = 260;
  const typed = /** @type {HTMLInputElement | null} */ (document.activeElement?.matches("input:not([type=checkbox],[type=radio],[type=password]),textarea") ? document.activeElement : null);
  const under = typed?.value ? typed.getBoundingClientRect() : null;
  const isFloating = (/** @type {Element} */ element) => {
    for (let around = /** @type {Element | null} */ (element); around && !around.contains(typed); around = around.parentElement) if (/^(absolute|fixed)$/.test(getComputedStyle(around).position)) return true;
    return false;
  };
  for (let down = LINE_STEP; under && down < LOWEST; down += LINE_STEP) {
    const hit = document.elementFromPoint(under.left + Math.min(30, under.width / 2), under.bottom + down);
    const around = hit?.closest("li,[role=option]");
    // In some forms the whole question is an item of a list. That is not the suggestion.
    const item = /** @type {HTMLElement | null} */ (around && !around.contains(typed) ? around : hit);
    const label = inOneLine(item?.innerText ?? "").slice(0, 100);
    if (!item || !label || !isFloating(item) || item.closest("[data-kitefall]") || item.querySelector("[data-kitefall],li,input") || found.length >= MAX_ELEMENTS) continue;
    item.dataset.kitefall = String(found.length + 1);
    const field = found.find(({ element }) => element === typed)?.label;
    found.push({ element: item, label, line: `[${found.length + 1}] choice ${label} (suggested${field ? ` for ${field}` : ""})` });
  }
  // Booking websites draw classes, dates and seats as plain boxes. Only the hand that comes over them says that they can be pressed.
  const MOST_BOXES = 70;
  const LONGEST_BOX = 200;
  const SMALLEST = 12;
  const TALLEST = 400;
  const hasHand = (/** @type {Element | null} */ element) => Boolean(element && getComputedStyle(element).cursor === "pointer");
  // A calendar may have the hand over all of it. What can be pressed there is each day.
  const FEWEST_DAYS = 7;
  const holdsDays = (/** @type {Element} */ element) => element.querySelectorAll("td,a:not([href])").length >= FEWEST_DAYS;
  const isInBox = (/** @type {Element} */ element) => {
    for (let around = element.parentElement; hasHand(around); around = around?.parentElement ?? null) if (around && !holdsDays(around)) return true;
    return false;
  };
  // A button that can't be pressed yet waits for a choice. Then a small box with a border counts too, if there are more like it next to it.
  const [LOWEST_CHOICE, HIGHEST_CHOICE, WIDEST_CHOICE] = [24, 130, 360];
  const FADED = 0.75;
  const isOff = (/** @type {Element} */ button) => { const { opacity, cursor } = getComputedStyle(button); return button.matches(":disabled,[aria-disabled=true]") || /\bdisabled?\b/i.test(button.className) || Number(opacity) < FADED || cursor === "not-allowed"; };
  const isWaiting = [...document.querySelectorAll("button")].some((button) => button.checkVisibility() && button.getBoundingClientRect().width > 0 && isOff(button));
  const hasBorder = (/** @type {Element} */ element) => { const { height, width } = element.getBoundingClientRect(); const { borderTopWidth, borderLeftWidth } = getComputedStyle(element); return height >= LOWEST_CHOICE && height <= HIGHEST_CHOICE && width <= WIDEST_CHOICE && parseFloat(borderTopWidth) > 0 && parseFloat(borderLeftWidth) > 0; };
  const looksChosen = (/** @type {Element} */ element) => {
    if (!isWaiting || !hasBorder(element) || element.parentElement?.closest("[data-kitefall-box]")) return false;
    const around = element.closest("tr,ul,ol") ?? element.parentElement;
    return [...(around?.querySelectorAll(element.tagName) ?? [])].some((other) => other !== element && !element.contains(other) && !other.contains(element) && hasBorder(other));
  };
  const known = new Set(found.map(({ label }) => label));
  let boxes = 0;
  for (const element of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("div,span,td,li,p,strong,b,a:not([href])"))) {
    if (found.length >= MAX_ELEMENTS || boxes >= MOST_BOXES) break;
    const box = element.getBoundingClientRect();
    if (box.bottom <= 0 || box.top >= innerHeight * 3 || box.width < SMALLEST || box.height < SMALLEST || box.height > TALLEST) continue;
    if (!(hasHand(element) ? !holdsDays(element) && !isInBox(element) : looksChosen(element)) || element.closest("[data-kitefall],label") || element.querySelector("[data-kitefall],input,select,textarea")) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const label = inOneLine(element.getAttribute("aria-label") || element.innerText || "");
    if (!label || label.length > LONGEST_BOX || known.has(label)) continue;
    // The page may only listen on the day itself, not on the cell around it.
    let inner = element;
    while (inner.children.length === 1 && inOneLine(/** @type {HTMLElement} */ (inner.children[0]).innerText ?? "") === label) inner = /** @type {HTMLElement} */ (inner.children[0]);
    boxes += 1;
    inner.dataset.kitefall = String(found.length + 1);
    inner.dataset.kitefallBox = "";
    found.push({ element: inner, label: label.slice(0, 100), line: `[${found.length + 1}] box ${label.slice(0, 100)}` });
  }
  // Four buttons called "Download" say nothing about which year each one is for, so the row they stand in does.
  const isPressed = (/** @type {Element} */ element) => element.matches("button,[role=button],input,[data-kitefall-box]");
  /** The largest part of the page with only this one of its name in it, such as the card of one train. */
  const partOf = (/** @type {HTMLElement} */ element, /** @type {string} */ label) => {
    const twins = found.filter((other) => other.element !== element && other.label === label).map((other) => other.element);
    let part = element;
    while (part.parentElement && part.parentElement !== document.body && !twins.some((twin) => part.parentElement?.contains(twin))) part = part.parentElement;
    return part;
  };
  const rowOf = (/** @type {HTMLElement} */ element, /** @type {string} */ label) => {
    const row = /** @type {HTMLElement | null} */ (isPressed(element) ? partOf(element, label) : element.closest("tr,[role=row],li"));
    return row ? row.innerText.replace(/\s+/g, " ").replace(label, "").trim().slice(0, 120) : "";
  };
  const times = new Map();
  for (const { label } of found) times.set(label, (times.get(label) ?? 0) + 1);
  const lines = found.map(({ element, label, line }) => {
    const row = label && times.get(label) > 1 && !element.dataset.kitefallAsks ? rowOf(element, label) : "";
    return row ? `${line} (in the row: ${row})` : line;
  });
  const main = /** @type {HTMLElement} */ (document.querySelector("main,[role=main]") ?? document.body);
  const text = main.innerText.replace(/\n\s*\n+/g, "\n");
  // Where it went for certain words, the text begins with them. Elsewhere this is only about right, which will do.
  const { kitefallFrom: from } = /** @type {{ kitefallFrom?: { line: string, y: number } }} */ (globalThis);
  const sought = from && Math.abs(from.y - scrollY) < 2 ? text.indexOf(from.line) : -1;
  const start = sought >= 0 ? sought : scrollY > 0 ? Math.floor((scrollY / document.documentElement.scrollHeight) * text.length) : 0;
  // Or a short page looks as if it was cut off, and is opened and searched all over again. A longer one may still grow when it is scrolled.
  const isAll = text.length - start <= MAX_TEXT && lines.length < MAX_ELEMENTS && document.documentElement.scrollHeight - scrollY <= innerHeight * 3;
  return `URL: ${location.href}\nTitle: ${document.title}\n\nThings you can use:\n${lines.join("\n")}\n\nText from here on${start ? " (scrolled)" : ""}:\n${text.slice(start, start + MAX_TEXT)}${isAll ? "\n(End of the page. You have seen all of it.)" : ""}`;
}

/** A check only a person can do that is still open: a whole page of it, a box to tick, or letters to type. Kitefall never tries to solve one, and only marks where it is. @returns {"page" | "box" | "letters" | null} */
export function robotCheckIn() {
  const FEWEST_LETTERS = 4;
  const isShown = (/** @type {Element | null | undefined} */ element, width = 40, height = 14) => {
    const box = element?.getBoundingClientRect();
    return Boolean(element && box && box.width >= width && box.height >= height && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  };
  const found = (/** @type {Element | null | undefined} */ element, /** @type {"page" | "box" | "letters" | null} */ kind) => {
    const before = document.querySelector("[data-kitefall-check]");
    if (before !== (element ?? null)) { before?.removeAttribute("data-kitefall-check"); element?.setAttribute("data-kitefall-check", ""); }
    return kind;
  };
  const answer = /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("[name=g-recaptcha-response],[name=h-captcha-response],[name=cf-turnstile-response]"));
  const frames = /** @type {HTMLIFrameElement[]} */ ([...document.querySelectorAll("iframe[src*='/recaptcha/'],iframe[src*='hcaptcha.com'],iframe[src*='challenges.cloudflare.com']")]);
  // The pictures to pick from open over the box to tick, and are the larger of the two.
  const shown = frames.filter((frame) => !frame.src.includes("size=invisible") && isShown(frame, 200, 50)).sort((a, b) => b.offsetHeight - a.offsetHeight);
  const holder = [document.querySelector(".cf-turnstile"), answer[0]?.parentElement].find((element) => isShown(element, 200, 50));
  if (/^(just a moment|attention required|verify(ing)? you are human)/i.test(document.title) && document.querySelector("#challenge-form,#challenge-running,#challenge-stage,script[src*='challenge-platform'],[name=cf-turnstile-response]")) return found(shown[0] ?? holder, "page");
  const isPassed = answer.length > 0 && [...answer].every(({ value }) => value !== "");
  const box = shown[0] ?? (isShown(document.querySelector(".cf-turnstile"), 200, 50) ? holder : null);
  if (box && !isPassed) return found(box, "box");
  for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("input:not([type=hidden],[type=submit],[type=button],[type=checkbox],[type=radio])"))) {
    const names = [field.name, field.id, field.placeholder, field.getAttribute("aria-label"), field.labels?.[0]?.innerText].join(" ");
    if (/captcha|(characters|letters|text|code|digits)\b.{0,20}\b(image|picture|shown|above|below)\b/i.test(names) && field.value.trim().length < FEWEST_LETTERS && isShown(field)) return found(field, "letters");
  }
  return found(null, null);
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
  // Some pages give a form a plain button and press it by script. If it is the only one, it says what the form does.
  const plain = form ? [...form.querySelectorAll("button[type=button],input[type=button]")].filter((item) => item.checkVisibility()) : [];
  const button = /** @type {HTMLInputElement | null | undefined} */ (form?.querySelector("button:not([type=button],[type=reset]),input[type=submit]") ?? (plain.length === 1 ? plain[0] : null));
  const submit = (button?.innerText || button?.value || "").replace(/\s+/g, " ").trim().slice(0, 100);
  const nameOf = (/** @type {Element} */ item) => { const field = /** @type {HTMLInputElement} */ (item); return `${field.labels?.[0]?.innerText || field.getAttribute("aria-label") || field.placeholder || field.name || "no name"} (${field.type})`.replace(/\s+/g, " ").trim().slice(0, 80); };
  const heading = form && [...document.querySelectorAll("h1,h2,h3,legend")].filter((item) => item.checkVisibility() && Boolean(item.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1);
  const about = [document.title, heading && /** @type {HTMLElement} */ (heading).innerText].filter(Boolean).join(", ").replace(/\s+/g, " ").slice(0, 200);
  // Buttons with the same name, each with the row it stands in. A press on the wrong one brings the wrong file.
  const nameIs = (/** @type {Element} */ item) => (item.getAttribute("aria-label") || /** @type {HTMLElement} */ (item).innerText || "").replace(/\s+/g, " ").trim();
  const own = nameIs(element);
  const twins = own && element.matches("a[href],button,[role=button],[role=link],[data-kitefall-box]") ? /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-kitefall]")]).filter((item) => nameIs(item) === own) : [];
  // What a button that is there several times stands with, such as its own train. Without it nobody can say yes to "Book now".
  const LONGEST_PART = 90;
  let part = /** @type {HTMLElement} */ (element);
  if (twins.length > 1) while (part.parentElement && part.parentElement !== document.body && !twins.some((twin) => twin !== element && part.parentElement?.contains(twin))) part = part.parentElement;
  const partWords = part === element ? "" : part.innerText.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter((line) => line && line !== own).join(", ");
  const partShown = partWords.length > LONGEST_PART ? `${partWords.slice(0, LONGEST_PART).replace(/,?\s\S*$/, "")}…` : partWords;
  const alike = twins.slice(0, 12).flatMap((item) => {
    const row = /** @type {HTMLElement | null} */ (item.closest("tr,[role=row],li"));
    return row ? [`[${item.dataset.kitefall}] ${row.innerText.replace(/\s+/g, " ").replace(own, "").trim().slice(0, 120)}`] : [];
  });
  // It can be there and still do nothing, until something else on the page is chosen.
  const FADED = 0.75;
  const { opacity, cursor } = getComputedStyle(element);
  const isOff = element.matches("button,[role=button],input[type=submit],input[type=button]") && (element.getAttribute("aria-disabled") === "true" || /\bdisabled?\b/i.test(element.className) || Number(opacity) < FADED || cursor === "not-allowed");
  return {
    ...(alike.length > 1 && { alike }),
    ...(partShown && { part: partShown }),
    ...(element.dataset.kitefallAsks && { asks: element.dataset.kitefallAsks }),
    ...(element.checked && { isTicked: true }),
    ...(isOff && { isOff: true }),
    // A search box shows suggestions too, but takes anything.
    ...(element.matches("input:not([type=search])") && !/search|find|keyword|query/i.test([element.name, element.placeholder, element.getAttribute("aria-label"), element.labels?.[0]?.innerText].join(" ")) && (/^(list|both)$/.test(element.getAttribute("aria-autocomplete") ?? "") || role === "combobox" || element.getAttribute("aria-haspopup") === "listbox" || element.dataset.kitefallList) && { suggests: true }),
    // A plain box does what a button does, so the same rules hold for it.
    tag: role === "button" || element.matches("[data-kitefall-box]") ? "button" : element.tagName.toLowerCase(),
    type: role === "checkbox" ? "checkbox" : element.matches("[data-kitefall-box]") ? "button" : (element.type ?? ""),
    ...(element.type === "file" && { upload: { takes: element.accept.slice(0, 500), says: element.dataset.kitefallSays ?? "", isMany: element.multiple } }),
    label: (element.dataset.kitefallUpload || element.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || (/^(submit|button|reset)$/.test(element.type) ? element.value : element.getAttribute("alt")) || element.placeholder || element.name || "").replace(/\s+/g, " ").trim().slice(0, 100),
    form: form ? { isSearch, fields: fields.length, empty, written, ...(submit && { submit }), about, asks: fields.slice(0, MAX_EMPTY).map(nameOf) } : null,
  };
}

/** Moves a small kite to the element, so anyone watching can follow along. @param {number} number @returns {Promise<string | void>} */
export async function pointIn(number) {
  // Of a hidden upload box the user only sees the button for it.
  const element = document.querySelector(`[data-kitefall-for="${Number(number)}"]`) ?? document.querySelector(`[data-kitefall="${Number(number)}"]`);
  if (!element) return "There is no element with that number now";
  element.scrollIntoView({ block: "center", behavior: "instant" });
  let host = /** @type {HTMLElement | null} */ (document.querySelector("kitefall-cursor"));
  if (!host) {
    host = document.createElement("kitefall-cursor");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const inside = host.attachShadow({ mode: "open" });
    // Built piece by piece and without a style element, because strict pages allow neither markup in text nor styles of others.
    const look = new CSSStyleSheet();
    look.replaceSync(`
      i,svg{position:absolute;left:0;top:0;transition:transform .34s cubic-bezier(.3,.8,.3,1),width .34s,height .34s}
      i{border:2px solid #d63f12;border-radius:8px;box-shadow:0 0 0 3px rgb(214 63 18/.22)}
      svg{width:36px;height:36px;filter:drop-shadow(0 3px 4px rgb(16 32 56/.35))}
      path{fill:#d63f12;stroke:#fff;stroke-width:1.6;stroke-linejoin:round}
      path+path{fill:none;stroke-width:1;stroke-opacity:.7}
      @media (prefers-reduced-motion:reduce){i,svg{transition:none}}`);
    inside.adoptedStyleSheets = [look];
    const kite = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    kite.setAttribute("viewBox", "0 0 24 24");
    for (const line of ["M2 2l12.5 3.2 6.5 15.8-15.8-6.5z", "M2 2l19 19M14.5 5.2l-9.3 9.3"]) { const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", line); kite.append(path); }
    inside.append(document.createElement("i"), kite);
    document.documentElement.append(host);
  }
  const ring = /** @type {HTMLElement} */ (host.shadowRoot?.querySelector("i"));
  const arrow = /** @type {SVGElement} */ (host.shadowRoot?.querySelector("svg"));
  const here = host;
  const turn = here.dataset.turn = String(Number(here.dataset.turn ?? 0) + 1);
  const put = () => {
    const box = element.getBoundingClientRect();
    ring.style.width = `${box.width + 4}px`;
    ring.style.height = `${box.height + 4}px`;
    ring.style.transform = `translate(${box.left - 5}px, ${box.top - 5}px)`;
    arrow.style.transform = `translate(${box.left + Math.min(box.width / 2, 160)}px, ${box.top + box.height / 2}px)`;
  };
  for (const part of [ring, arrow]) { part.style.transition = ""; part.style.visibility = ""; }
  put();
  await new Promise((done) => setTimeout(done, 360));
  /** Whether the page has put something over it, such as a question of its own. */
  const isCovered = () => {
    const box = element.getBoundingClientRect();
    for (let over = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); over && !over.contains(element) && !element.contains(over); over = over.parentElement) if (getComputedStyle(over).position === "fixed") return true;
    return false;
  };
  // The page may still move, as when a line above goes away. So the kite stays with the element, and goes when that is gone.
  const stay = () => {
    if (!here.isConnected || here.dataset.turn !== turn) return;
    const isThere = element.isConnected && element.checkVisibility();
    for (const part of [ring, arrow]) { part.style.transition = "none"; part.style.visibility = isThere && !isCovered() ? "" : "hidden"; }
    if (!isThere) return;
    put();
    requestAnimationFrame(stay);
  };
  stay();
}

/** How many signs of something still loading can be seen. A site may always show one, so only more than before a press mean that its answer is still on its way. @returns {number} */
export function busyIn() {
  const SAYS_WAIT = /^(please wait|loading|just a moment|one moment|fetching)\b[\s.…]*$/i;
  const signs = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[aria-busy=true],[role=progressbar],[class*=loader i],[class*=loading i],[class*=spinner i],[id*=loader i]")]);
  const written = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (written.nextNode()) if (SAYS_WAIT.test(written.currentNode.textContent?.trim() ?? "") && written.currentNode.parentElement) signs.push(written.currentNode.parentElement);
  return [...new Set(signs)].filter((sign) => {
    const { width, height } = sign.getBoundingClientRect();
    return width > 0 && height > 0 && sign.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }).length;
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
  // Some calendars only believe what comes with a key, and put the old day back otherwise. A phone's keyboard doesn't say which key it was either.
  const key = { key: "Unidentified", keyCode: 229, bubbles: true, cancelable: true };
  element.dispatchEvent(new KeyboardEvent("keydown", key));
  // Frameworks such as React only notice a change made through the browser's own setter.
  const kind = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(element, text);
  element.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  element.dispatchEvent(new KeyboardEvent("keyup", key));
  // "change" says that the field was left. One that only takes its own suggestions empties itself then, so it hears it when it really is left.
  const suggests = /^(list|both)$/.test(element.getAttribute("aria-autocomplete") ?? "") || element.getAttribute("role") === "combobox" || element.getAttribute("aria-haspopup") === "listbox" || Boolean(element.dataset.kitefallList);
  const leave = () => element.dispatchEvent(new Event("change", { bubbles: true }));
  if (suggests) element.addEventListener("blur", leave, { once: true });
  else leave();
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

/** Puts a file into an upload box, the way a person does who drops it there. @param {{ number: number, name: string, type: string, data: string, isMore: boolean }} file @returns {{ failed: string | null, holds: string[] }} */
export function attachIn({ number, name, type, data, isMore }) {
  const field = document.querySelector(`[data-kitefall="${Number(number)}"]`);
  if (!(field instanceof HTMLInputElement) || field.type !== "file") return { failed: "There is no upload box with that number now", holds: [] };
  if (field.disabled) return { failed: "That upload box is switched off now", holds: [] };
  const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
  const given = new DataTransfer();
  for (const file of isMore && field.multiple ? field.files ?? [] : []) given.items.add(file);
  given.items.add(new File([bytes], name, { type, lastModified: Date.now() }));
  field.files = given.files;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  return { failed: null, holds: [...field.files ?? []].map((file) => file.name) };
}

/**
 * For the next moment, a button that opens the laptop's own window for picking a file opens none, as nobody is there to pick. The upload box
 * behind it is marked instead, so that a file can be put in it. Some pages only make that box at the press. Runs in the page's own world.
 * @param {number} number
 */
export function catchUploadsIn(number) {
  const HOLD_MS = 1500;
  const button = /** @type {HTMLElement | null} */ (document.querySelector(`[data-kitefall="${Number(number)}"]`));
  const name = (button?.getAttribute("aria-label") || button?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 100);
  document.querySelectorAll("[data-kitefall-kept]").forEach((left) => { left.remove(); });
  const keep = (/** @type {HTMLInputElement} */ field) => {
    if (!field.isConnected) { field.hidden = true; field.setAttribute("data-kitefall-kept", ""); document.body.append(field); }
    field.setAttribute("data-kitefall-pressed", name);
  };
  const isUpload = (/** @type {unknown} */ field) => field instanceof HTMLInputElement && field.type === "file";
  const hold = (/** @type {Event} */ event) => { if (isUpload(event.target)) { event.preventDefault(); keep(/** @type {HTMLInputElement} */ (event.target)); } };
  const prototype = HTMLInputElement.prototype;
  const { click, showPicker } = prototype;
  const hadClick = Object.hasOwn(prototype, "click");
  prototype.click = function () { if (isUpload(this) && !this.isConnected) keep(this); else click.call(this); };
  prototype.showPicker = function () { if (isUpload(this)) keep(this); else showPicker.call(this); };
  addEventListener("click", hold, true);
  setTimeout(() => {
    removeEventListener("click", hold, true);
    prototype.showPicker = showPicker;
    if (hadClick) prototype.click = click; else Reflect.deleteProperty(prototype, "click");
  }, HOLD_MS);
}

/** Clicks or presses Enter, but only if it is still the element that was checked. @param {number} number @param {"click" | "enter"} action @param {string} expected @returns {string | void} */
export function pressIn(number, action, expected) {
  const element = /** @type {HTMLInputElement | null} */ (document.querySelector(`[data-kitefall="${Number(number)}"]`));
  if (!element) return "There is no element with that number now";
  const label = (element.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || (/^(submit|button|reset)$/.test(element.type) ? element.value : element.getAttribute("alt")) || element.placeholder || element.name || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (label !== expected) return "The page changed. Look at it again";
  element.focus();
  if (action === "click") {
    // A hand presses what lies in the middle, and a page may only listen right there, such as on the link inside a tab.
    const box = element.getBoundingClientRect();
    const middle = element.matches("a[href],button,input,select,textarea,label") ? null : document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    (middle instanceof HTMLElement && middle.closest("[data-kitefall]") === element ? middle : element).click();
    return;
  }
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

/** One screen further down, or straight to the first place with these words. @param {string} [words] @returns {boolean} False if the end was reached before, or the words are nowhere. */
export function scrollIn(words = "") {
  const inOneLine = (/** @type {string} */ text) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const wanted = inOneLine(words);
  if (wanted) {
    const has = (/** @type {Element} */ element) => element instanceof HTMLElement && inOneLine(element.innerText).includes(wanted);
    if (!has(document.body)) return false;
    let place = /** @type {HTMLElement} */ (document.body);
    for (let next = /** @type {Element | undefined} */ (place); next; next = [...place.children].find(has)) place = /** @type {HTMLElement} */ (next);
    place.scrollIntoView({ block: "start", behavior: "instant" });
    // Many pages have a bar that stays at the top and would cover it.
    scrollBy({ top: -innerHeight / 5, behavior: "instant" });
    /** @type {{ kitefallFrom?: { line: string, y: number } }} */ (globalThis).kitefallFrom = { line: place.innerText.trim().split("\n", 1)[0], y: scrollY };
    return true;
  }
  const canGoOn = scrollY + innerHeight < document.documentElement.scrollHeight - 2;
  scrollBy({ top: innerHeight * 0.85, behavior: "instant" });
  return canGoOn;
}

/** @typedef {{ kitefallLeftAt?: number, kitefallDrawnAt?: number, kitefallIsHere?: boolean, kitefallSize?: number, kitefallSteadyAt?: number, kitefallFilledAt?: number }} WithStage */
/**
 * Whether the page can be read and used by now. Its last pictures and counters may still be on their way then, which takes a minute on a slow website.
 * "coming" is a page that is still being written. "leaving" is one that said it is about to be left for the next.
 * @returns {"here" | "coming" | "leaving"}
 */
export function stageIn() {
  /** The longest wait for the page after this one. A file that was saved instead never brings one. */
  const LEAVES_WITHIN_MS = 15_000;
  const FEW_LETTERS = 200;
  const SETTLES_MS = 300;
  /** Some pages draw themselves only after they have loaded. */
  const DRAWS_MS = 3500;
  const page = /** @type {WithStage} */ (globalThis);
  if (page.kitefallLeftAt === undefined) {
    page.kitefallLeftAt = 0;
    addEventListener("beforeunload", () => { page.kitefallLeftAt = Date.now(); });
  }
  if (Date.now() - page.kitefallLeftAt < LEAVES_WITHIN_MS) return "leaving";
  if (page.kitefallIsHere) return "here";
  if (document.readyState === "loading") {
    // Some shops keep sending bits of a page long after all of it is on the screen. So a page full of words that stopped growing will do.
    const FULL_OF_LETTERS = 1000;
    const STEADY_MS = 1200;
    const LONG_ENOUGH_MS = 5000;
    const size = document.getElementsByTagName("*").length;
    if (size !== page.kitefallSize) { page.kitefallSize = size; page.kitefallSteadyAt = Date.now(); }
    if ((document.body?.innerText.trim().length ?? 0) < FULL_OF_LETTERS) return "coming";
    page.kitefallFilledAt ??= Date.now();
    const isSteady = Date.now() - (page.kitefallSteadyAt ?? 0) >= STEADY_MS;
    return isSteady || Date.now() - page.kitefallFilledAt >= LONG_ENOUGH_MS ? "here" : "coming";
  }
  page.kitefallDrawnAt ??= Date.now();
  const hasWords = (document.body?.innerText.trim().length ?? 0) > FEW_LETTERS;
  page.kitefallIsHere = Date.now() - page.kitefallDrawnAt >= (hasWords ? SETTLES_MS : DRAWS_MS);
  return page.kitefallIsHere ? "here" : "coming";
}

/** What was pressed saved a file, so the page stays after all. */
export function stayIn() {
  /** @type {WithStage} */ (globalThis).kitefallLeftAt = 0;
}
