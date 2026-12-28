// Shows the user the exact place on a page where they are needed: a pen circle with a paper tag on a thread.
// Like in inpage.js, each function is sent to the page on its own, so none of them can use anything defined outside itself.
// The first one leaves its answer on the page's global object, where the second one finds it.

/** @typedef {"name" | "password" | "code" | "card" | "private" | "check" | "letters" | "press" | "other"} SpotKind */
/** @typedef {{ kind: SpotKind, elements: Element[] }} Spot */
/** With `theirs` it is an answer too if they press the circled button themselves, or leave the page it was asked `from`. With `hint` the tag has a field for the user's answer in it, with `picks` a button for each answer, and `words.other` is the question. @typedef {{ number: number | null, words: Record<SpotKind, string>, done: string, hint?: string, theirs?: { says: string, from: string }, picks?: { label: string, says: string }[] }} Mark */
/** `said` is the answer the user has sent. @typedef {"open" | "clear" | "done" | { said: string }} Circled */
/** @typedef {{ kitefallSpot?: (number: number | null) => Spot | null, kitefallCircle?: { kind: string, look: (mark: Mark) => Circled, stop: () => void } }} WithCircle */

/** Works out what the user has to do next on this page. It sees whether a field is filled in, and never passes on what is in it. @param {string} privateWords */
export function seekSpotIn(privateWords) {
  const page = /** @type {WithCircle} */ (/** @type {unknown} */ (globalThis));
  if (page.kitefallSpot) return;
  const TYPING_MS = 900;
  const FEWEST_BOXES = 4;
  const NAME_WITHIN = 160;
  const PAYMENT_FRAMES = /razorpay|stripe|payu|cashfree|juspay|billdesk|ccavenue|paytm|phonepe/i;
  const isPrivate = new RegExp(privateWords, "i");
  const isShown = (/** @type {Element} */ element, width = 8, height = 8) => {
    const box = element.getBoundingClientRect();
    return box.width >= width && box.height >= height && element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const inputs = () => /** @type {HTMLInputElement[]} */ ([...document.querySelectorAll("input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset],[type=checkbox],[type=radio],[type=file],[type=range],[type=color])")])
    .filter((field) => !field.disabled && !field.readOnly && isShown(field));
  const nameOf = (/** @type {HTMLInputElement} */ field) => [field.labels?.[0]?.innerText, field.getAttribute("aria-label"), field.placeholder, field.name, field.autocomplete].join(" ").replace(/[_-]+/g, " ");
  /** @returns {SpotKind | null} */
  const kindOf = (/** @type {HTMLInputElement} */ field) => {
    const name = nameOf(field);
    if (/captcha/i.test(name)) return null;
    if (/\bcard|\bcvv\b|\bcvc\b|expiry|\bupi\b|\bvpa\b|\bcc (number|csc|exp|name)/i.test(name)) return "card";
    if (/\botp\b|one.time|verification code|digit code|passcode|\bpin\b(?!.?code)/i.test(name)) return "code";
    if (field.type === "password") return "password";
    return isPrivate.test(name) ? "private" : null;
  };
  /** How long each field has been left alone, as the circle shouldn't run away from someone who is still typing. @type {WeakMap<HTMLInputElement, { length: number, at: number }>} */
  const typing = new WeakMap();
  const isOpen = (/** @type {HTMLInputElement} */ field) => {
    const { length } = field.value;
    if (typing.get(field)?.length !== length) typing.set(field, { length, at: Date.now() });
    if (length === 0 || field.matches(":invalid")) return true;
    return document.activeElement === field && length !== field.maxLength && Date.now() - (typing.get(field)?.at ?? 0) < TYPING_MS;
  };
  const labelOf = (/** @type {HTMLInputElement} */ button) => (button.innerText || button.value || button.getAttribute("aria-label") || "").trim();
  /** The button that sends what was just filled in. */
  const buttonAfter = (/** @type {HTMLFormElement | null} */ form, /** @type {Element} */ last) => {
    const buttons = /** @type {HTMLInputElement[]} */ ([...(form ?? document).querySelectorAll("button,input[type=submit],input[type=button],[role=button]")]).filter((button) => isShown(button) && !button.disabled);
    const after = buttons.filter((button) => last.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
    return (form && buttons.find(({ type }) => type === "submit")) || after.find((button) => /^(sign ?in|log ?in|verify|continue|submit|proceed|next|confirm|pay|done)\b/i.test(labelOf(button))) || null;
  };
  const inOrder = (/** @type {Element} */ a, /** @type {Element} */ b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

  page.kitefallSpot = (number) => {
    const named = /** @type {HTMLInputElement | null} */ (number === null ? null : document.querySelector(`[data-kitefall-for="${number}"]`) ?? document.querySelector(`[data-kitefall="${number}"]`));
    const chosen = named && isShown(named) ? named : null;
    const shown = inputs();
    const single = shown.filter(({ maxLength }) => maxLength === 1);
    const boxes = single.length >= FEWEST_BOXES ? single : [];
    const kept = shown.filter((field) => !boxes.includes(field)).flatMap((field) => { const kind = kindOf(field); return kind ? [{ kind, field }] : []; });
    // Two forms on one page are often a sign-in and a registration. Only one of them is meant.
    const inUse = kept.find(({ field }) => field === document.activeElement) ?? kept.find(({ field }) => field.value !== "") ?? kept[0];
    const form = chosen ? chosen.form ?? chosen.closest("form") : inUse?.field.form ?? null;
    const own = kept.filter(({ field }) => field.form === form);
    const password = own.find(({ kind }) => kind === "password")?.field;
    // Many pages have no form element. There the name is right above the password.
    const isAbove = (/** @type {HTMLInputElement} */ field, /** @type {HTMLInputElement} */ below) => { const gap = below.getBoundingClientRect().top - field.getBoundingClientRect().bottom; return gap >= 0 && gap < NAME_WITHIN; };
    const names = password ? shown.filter((field) => field.form === form && /^(text|email|tel)$/.test(field.type) && !kindOf(field) && !/captcha/i.test(nameOf(field)) && inOrder(field, password) < 0 && (form || isAbove(field, password))) : [];
    const check = document.querySelector("[data-kitefall-check]");
    /** @type {Spot[]} */
    const open = [
      ...names.filter(isOpen).map((field) => /** @type {Spot} */ ({ kind: "name", elements: [field] })),
      ...own.filter(({ field }) => isOpen(field)).map(({ kind, field }) => ({ kind, elements: [field] })),
      ...(boxes.some(({ value }) => value === "") ? [/** @type {Spot} */ ({ kind: "code", elements: boxes })] : []),
      ...(check && isShown(check) ? [/** @type {Spot} */ ({ kind: check.tagName === "INPUT" ? "letters" : "check", elements: [check] })] : []),
    ].sort((a, b) => inOrder(a.elements[0], b.elements[0]));
    if (open.length > 0) return open.find(({ elements }) => elements.includes(/** @type {Element} */ (document.activeElement))) ?? open[0];
    const last = own.at(-1)?.field ?? boxes.at(-1);
    const isField = chosen?.matches("input:not([type=submit],[type=button],[type=image],[type=checkbox],[type=radio]),textarea,select");
    if (last) {
      const button = chosen && !isField ? chosen : buttonAfter(last.form, last);
      return button ? { kind: "press", elements: [button] } : null;
    }
    if (chosen) return (isField ? isOpen(chosen) : !chosen.checked) ? { kind: "other", elements: [chosen] } : null;
    // Nobody can look into the box of a payment company, so all of it is the place.
    const frame = [...document.querySelectorAll("iframe")].find((item) => PAYMENT_FRAMES.test(`${item.src} ${item.name}`) && isShown(item, 200, 60));
    return frame ? { kind: "card", elements: [frame] } : null;
  };
}

/** Draws the circle around that place and keeps it there, until the user has done everything or it is called with null. Can be called as often as you like. @param {Mark | null} mark @returns {Promise<Circled>} */
export async function circleIn(mark) {
  const page = /** @type {WithCircle} */ (/** @type {unknown} */ (globalThis));
  if (!mark) { page.kitefallCircle?.stop(); return "clear"; }
  const isWritten = mark.hint !== undefined;
  const picks = mark.picks ?? [];
  const asks = isWritten || picks.length > 0;
  const kind = JSON.stringify([isWritten, picks]);
  if (page.kitefallCircle?.kind === kind) return page.kitefallCircle.look(mark);
  page.kitefallCircle?.stop();

  const LOOK_MS = 250;
  const DRAWN_MS = 750;
  const TOO_SOON_MS = 500;
  /** Pages take a button away and put it back as they draw themselves again. */
  const GONE_MS = 1000;
  /** A little longer than Kitefall takes to go on by itself after a CAPTCHA. */
  const ALONE_MS = 4000;
  /** Kitefall looks at the circle all the time. If it hasn't for this long, it was closed, and nobody would hear the button. */
  const FORGOTTEN_MS = 45_000;
  const [PAD_X, PAD_Y, EDGE, GAP, LABEL_ROOM] = [12, 10, 12, 52, 48];
  const SVG = "http://www.w3.org/2000/svg";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const make = (/** @type {string} */ name, /** @type {Record<string, string>} */ given = {}) => { const element = document.createElementNS(SVG, name); for (const [key, value] of Object.entries(given)) element.setAttribute(key, value); return element; };

  // Built piece by piece and without a style element, because strict pages allow neither markup in text nor styles of others.
  const host = document.createElement("kitefall-circle");
  host.popover = "manual";
  host.style.cssText = "all:initial;position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none;overflow:visible;z-index:2147483647;pointer-events:none";
  // What the user answers is for Kitefall, so the page can't look inside.
  const inside = host.attachShadow({ mode: asks ? "closed" : "open" });
  const look = new CSSStyleSheet();
  look.replaceSync(`
    svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
    path{fill:none;stroke-linecap:round;stroke-linejoin:round}
    .halo{stroke:#fff;stroke-opacity:.9;stroke-width:6.5}.loop{stroke:#d63f12;stroke-width:3.5}
    .under{stroke:#fff;stroke-opacity:.85;stroke-width:4}.thread{stroke:#83837e;stroke-width:1.5}
    .drawn .halo,.drawn .loop{stroke-dasharray:1;animation:draw .7s cubic-bezier(.45,.05,.3,1) both}
    .drawn .thread,.drawn .under,.drawn~div{animation:come .25s .5s cubic-bezier(.22,1,.36,1) both}
    div{position:absolute;left:0;top:0;box-sizing:border-box;width:max-content;max-width:264px;padding:14px 16px;border-radius:12px;background:#fff;color:#171716;box-shadow:0 0 0 1px rgb(23 23 22/.12),0 12px 28px -12px rgb(23 23 22/.4);font:500 15px/1.35 system-ui,sans-serif}
    p{margin:0 0 10px;overflow-wrap:anywhere;white-space:pre-line}
    button{all:unset;box-sizing:border-box;height:32px;padding:0 14px;border-radius:16px;background:#171716;color:#fff;font:500 14px/32px system-ui,sans-serif;cursor:pointer;pointer-events:auto}
    button:hover{background:#363634}button:focus-visible{outline:2px solid #d63f12;outline-offset:2px}
    .asks{width:360px;max-width:360px;pointer-events:auto;animation:come .25s cubic-bezier(.22,1,.36,1) both}
    .short{width:max-content;max-width:320px}
    section{display:flex;gap:8px}.asks:not(.short) section{flex-direction:column;margin:0 0 10px}
    .asks:not(.short) section button{height:auto;padding:9px 12px;border-radius:8px;line-height:1.3;overflow-wrap:anywhere}
    section button+button,.asks:not(.short) section button{background:#fff;color:#171716;box-shadow:inset 0 0 0 1px rgb(23 23 22/.3)}
    section button+button:hover,.asks:not(.short) section button:hover{background:#f3f3f1}
    input{all:unset;box-sizing:border-box;display:block;width:100%;height:40px;margin:0 0 10px;padding:0 12px;border-radius:8px;background:#fff;color:#171716;box-shadow:inset 0 0 0 1px rgb(23 23 22/.3);font:400 16px/40px system-ui,sans-serif;cursor:text}
    input:focus{box-shadow:inset 0 0 0 2px #d63f12}input::placeholder{color:#6b6b66}
    @keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
    @keyframes come{from{opacity:0}to{opacity:1}}
    @media (prefers-reduced-motion:reduce){.drawn *,.drawn~div,.asks{animation:none!important}}`);
  inside.adoptedStyleSheets = [look];
  const drawing = make("svg", { "aria-hidden": "true" });
  const [under, thread, halo, loop] = ["under", "thread", "halo", "loop"].map((name) => make("path", { class: name, ...(name === "halo" || name === "loop" ? { pathLength: "1" } : {}) }));
  drawing.append(under, thread, halo, loop);
  const [tag, says, done] = [document.createElement("div"), document.createElement("p"), document.createElement("button")];
  tag.setAttribute("role", "status");
  done.type = "button";
  const answer = document.createElement("input");
  answer.type = "text";
  answer.autocomplete = "off";
  answer.maxLength = 500;
  if (asks) tag.className = isWritten ? "asks" : "asks short";
  const row = document.createElement("section");
  for (const { label, says: meant } of picks) {
    const pick = document.createElement("button");
    pick.type = "button";
    pick.textContent = label;
    // A press that was meant for the page, as the question came up, is no answer.
    pick.addEventListener("click", ({ isTrusted }) => { if (!isTrusted || Date.now() - cameAt < TOO_SOON_MS) return; said = meant; host.remove(); });
    row.append(pick);
  }
  tag.append(says, ...(picks.length > 0 ? [row] : []), ...(isWritten ? [answer] : []), ...(isWritten || !asks ? [done] : []));
  inside.append(drawing, tag);

  /** @type {Spot | null} */
  let spot = null;
  let now = mark;
  let isDone = false;
  /** @type {string | null} */
  let said = null;
  /** What the page's own field held before, as they may just as well type it there. @type {string | null} */
  let heldBefore = null;
  let clearSince = 0;
  let wasThere = false;
  let goneSince = 0;
  let cameAt = 0;
  let calledAt = Date.now();
  // Pages close their own pop-ups when something outside is pressed. Focus stays in the field as well.
  for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) host.addEventListener(name, (event) => { event.stopPropagation(); if (name === "mousedown" && !asks) event.preventDefault(); });
  // Neither do its shortcuts start while an answer is typed.
  if (asks) for (const name of ["keydown", "keypress", "keyup", "beforeinput", "input", "paste", "focusin", "focusout"]) host.addEventListener(name, (event) => event.stopPropagation());
  const send = () => { if (!answer.value.trim()) { answer.focus(); return; } said = answer.value.trim(); host.remove(); };
  done.addEventListener("click", ({ isTrusted }) => { if (!isTrusted) return; if (asks) { send(); return; } isDone = true; host.remove(); });
  answer.addEventListener("keydown", ({ key, isTrusted, isComposing }) => { if (key === "Enter" && isTrusted && !isComposing) send(); });

  const boxOf = (/** @type {Element[]} */ elements) => {
    const field = elements[0].getBoundingClientRect();
    // The name of a field belongs in the circle with it, or the line goes right through the words.
    const label = elements.length === 1 ? /** @type {HTMLInputElement} */ (elements[0]).labels?.[0]?.getBoundingClientRect() : undefined;
    const isNear = label && label.width > 0 && label.top >= field.top - LABEL_ROOM && label.bottom <= field.bottom + LABEL_ROOM && label.left >= field.left - LABEL_ROOM && label.right <= field.right + LABEL_ROOM;
    const all = elements.map((element) => element.getBoundingClientRect());
    if (isNear) all.push(new DOMRect(label.left, label.top, label.width, Math.min(label.bottom, Math.max(field.bottom, label.top)) - label.top));
    return { left: Math.min(...all.map(({ left }) => left)), top: Math.min(...all.map(({ top }) => top)), right: Math.max(...all.map(({ right }) => right)), bottom: Math.max(...all.map(({ bottom }) => bottom)) };
  };
  /** One go with a pen: a little uneven, and a bit further than once around. */
  const loopAround = (/** @type {{ left: number, top: number, right: number, bottom: number }} */ box) => {
    const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    const [wide, high] = [(box.right - box.left) / 2 + PAD_X, (box.bottom - box.top) / 2 + PAD_Y];
    const [STEPS, START, TURN] = [72, -2.3, Math.PI * 2 + 0.55];
    const points = Array.from({ length: STEPS + 1 }, (_, step) => {
      const part = step / STEPS;
      const angle = START + part * TURN;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // Between an oval and a box, so it goes around the corners of a long field as well.
      const curve = (/** @type {number} */ value) => Math.sign(value) * Math.sqrt(Math.abs(value));
      const drift = 1.5 + 2 * Math.sin(angle * 2 + 0.6) + (part - 0.5) * 7;
      return `${(x + curve(cos) * wide + cos * drift).toFixed(1)} ${(y + curve(sin) * high + sin * drift).toFixed(1)}`;
    });
    return `M${points.join("L")}`;
  };
  /** Next to the circle where it hides the least. */
  const besides = (/** @type {{ left: number, top: number, right: number, bottom: number }} */ box) => {
    const { offsetWidth: wide, offsetHeight: high } = tag;
    const within = (/** @type {number} */ at, /** @type {number} */ size, /** @type {number} */ room) => Math.max(EDGE, Math.min(at, room - size - EDGE));
    const [middle, start] = [(box.top + box.bottom - high) / 2, box.left + 8];
    const others = [...document.querySelectorAll("input,button,select,textarea,a[href],label,h1,h2,iframe")].filter((element) => !spot?.elements.includes(element)).map((element) => element.getBoundingClientRect()).filter(({ width }) => width > 0);
    const places = [[box.right + GAP, middle], [start, box.bottom + GAP], [box.left - GAP - wide, middle], [start, box.top - GAP - high]].map(([left, top], order) => {
      const [x, y] = [within(left, wide, innerWidth), within(top, high, innerHeight)];
      const over = (/** @type {{ left: number, top: number, right: number, bottom: number }} */ other, extra = 0) => Math.max(0, Math.min(x + wide, other.right + extra) - Math.max(x, other.left - extra)) * Math.max(0, Math.min(y + high, other.bottom + extra) - Math.max(y, other.top - extra));
      return { x, y, order, hides: others.reduce((sum, other) => sum + over(other), 0) + over(box, PAD_X) * 100 };
    });
    return { ...places.reduce((best, place) => (place.hides < best.hides ? place : best)), wide, high };
  };
  /** The thread hangs a little, as every thread does. */
  const threadTo = (/** @type {{ left: number, top: number, right: number, bottom: number }} */ box, /** @type {ReturnType<typeof besides>} */ { x, y, order, wide, high }) => {
    const [from, to] = [
      [[box.right + PAD_X + 5, (box.top + box.bottom) / 2], [x, y + 22]], [[box.left + 28, box.bottom + PAD_Y], [x + 20, y]],
      [[box.left - PAD_X - 5, (box.top + box.bottom) / 2], [x + wide, y + 22]], [[box.left + 28, box.top - PAD_Y], [x + 20, y + high]],
    ][order];
    return `M${from.join(" ")}Q${(from[0] + to[0]) / 2} ${Math.max(from[1], to[1]) + 18} ${to.join(" ")}`;
  };
  const place = () => {
    if (!spot) return;
    const box = boxOf(spot.elements);
    const path = loopAround(box);
    const at = besides(box);
    const string = threadTo(box, at);
    for (const [line, d] of /** @type {const} */ ([[halo, path], [loop, path], [under, string], [thread, string]])) line.setAttribute("d", d);
    tag.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
  };
  const putOn = (/** @type {Element} */ parent) => { if (host.parentNode !== parent) { parent.append(host); host.showPopover(); } };
  const show = (/** @type {Spot} */ next) => {
    const [first] = next.elements;
    // Over a pop-up of the page there is only room for what belongs to it.
    putOn(first.closest("dialog:modal") ?? document.documentElement);
    drawing.style.display = "";
    const isNew = spot?.elements[0] !== first;
    spot = next;
    says.textContent = now.words[next.kind];
    done.textContent = now.done;
    if (!isNew) { place(); return; }
    const box = first.getBoundingClientRect();
    if (box.top < 60 || box.bottom > innerHeight - 60) first.scrollIntoView({ block: "center", behavior: "instant" });
    drawing.classList.remove("drawn");
    place();
    // Asking for the size makes Chrome start the drawing anew.
    void tag.offsetWidth;
    drawing.classList.add("drawn");
  };
  /** With nothing left to circle, such as on the page that says thank you, the tag waits in the corner. A question that is about no single field stands at the bottom, in the middle. */
  const showAlone = () => {
    putOn(document.querySelector("dialog:modal") ?? document.documentElement);
    drawing.style.display = "none";
    says.textContent = now.words.other;
    done.textContent = now.done;
    tag.style.transform = `translate(${Math.round(asks ? (innerWidth - tag.offsetWidth) / 2 : innerWidth - tag.offsetWidth - EDGE * 2)}px, ${innerHeight - tag.offsetHeight - EDGE * (asks ? 4 : 2)}px)`;
  };
  /** They have gone on by themselves, so there is nothing left to ask. */
  const sayTheirs = () => { if (said !== null || !now.theirs) return; said = now.theirs.says; host.remove(); };
  const pressedByThem = (/** @type {MouseEvent} */ event) => { if (event.isTrusted && spot && event.composedPath().includes(spot.elements[0])) sayTheirs(); };
  /** @returns {Circled} */
  const lookForAnswer = () => {
    const field = /** @type {HTMLInputElement | null} */ (now.number === null ? null : document.querySelector(`[data-kitefall-for="${now.number}"]`) ?? document.querySelector(`[data-kitefall="${now.number}"]`));
    if (isWritten && field?.checkVisibility()) {
      const held = String(field.value ?? "").trim();
      heldBefore ??= held;
      if (held && held !== heldBefore && document.activeElement !== field && said === null) { said = held; host.remove(); }
    }
    const isThere = Boolean(field?.checkVisibility());
    wasThere ||= isThere;
    const isGone = now.theirs && !isThere && (wasThere || location.href !== now.theirs.from);
    goneSince = isGone ? goneSince || Date.now() : 0;
    if (isGone && Date.now() - goneSince >= GONE_MS) sayTheirs();
    if (said !== null) return { said };
    const isFirst = !host.isConnected;
    answer.placeholder = now.hint ?? "";
    answer.setAttribute("aria-label", now.words.other);
    if (field?.checkVisibility()) show({ kind: "other", elements: [field] }); else { spot = null; showAlone(); }
    if (isFirst) cameAt = Date.now();
    if (isFirst && isWritten) answer.focus({ preventScroll: true });
    return "open";
  };
  /** @returns {Circled} */
  const lookAgain = () => {
    if (asks) return lookForAnswer();
    if (isDone) return "done";
    const next = page.kitefallSpot?.(now.number) ?? null;
    if (next) { clearSince = 0; show(next); return "open"; }
    spot = null;
    clearSince ||= Date.now();
    if (Date.now() - clearSince < ALONE_MS) host.remove();
    else showAlone();
    return "clear";
  };
  document.querySelector("kitefall-cursor")?.remove();
  addEventListener("scroll", place, { capture: true, passive: true });
  addEventListener("resize", place);
  if (asks) addEventListener("click", pressedByThem, true);
  const timer = setInterval(() => { if (Date.now() - calledAt > FORGOTTEN_MS) page.kitefallCircle?.stop(); else lookAgain(); }, LOOK_MS);
  page.kitefallCircle = {
    kind,
    look: (newest) => { now = newest; calledAt = Date.now(); return lookAgain(); },
    stop: () => { clearInterval(timer); removeEventListener("scroll", place, { capture: true }); removeEventListener("resize", place); removeEventListener("click", pressedByThem, true); host.remove(); delete page.kitefallCircle; },
  };
  const state = lookAgain();
  // A picture for the phone is taken right after this.
  if (state === "open" && !calm) await new Promise((drawn) => setTimeout(drawn, DRAWN_MS));
  return state;
}
