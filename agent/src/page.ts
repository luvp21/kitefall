import type { Page } from "playwright-core";
import type { ElementFacts } from "./gate.ts";

const MAX_ELEMENTS = 130;
const MAX_TEXT = 9000;

/** Describes the page in words and numbers every element the agent can use. */
export const readPage = (page: Page): Promise<string> => page.evaluate(({ maxElements, maxText }) => {
  document.querySelectorAll("[data-bhai]").forEach((element) => element.removeAttribute("data-bhai"));
  const lines: string[] = [];
  const usable = "a[href],button,input,select,textarea,[role=button],[role=link],[role=combobox],[role=option],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[contenteditable=true]";
  for (const element of document.querySelectorAll<HTMLElement>(usable)) {
    if (lines.length >= maxElements) break;
    const box = element.getBoundingClientRect();
    const isNear = box.bottom > 0 && box.top < innerHeight * 3 && box.width > 0 && box.height > 0;
    if (!isNear || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || element.matches(":disabled")) continue;
    const field = element as HTMLInputElement;
    const label = (field.labels?.[0]?.innerText || element.getAttribute("aria-label") || element.innerText || field.placeholder || field.name || element.title || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (!label && element.tagName === "A") continue;
    const number = lines.length + 1;
    element.dataset.bhai = String(number);
    let state = "";
    if (field.type === "checkbox" || field.type === "radio") state = field.checked ? "(ticked)" : "(not ticked)";
    else if (element instanceof HTMLSelectElement) state = `(chosen: "${element.selectedOptions[0]?.label ?? ""}", options: ${[...element.options].slice(0, 40).map((option) => option.label).join(" | ")})`;
    else if (field.type === "password") state = "(private)";
    else if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") state = `(has: "${field.value.slice(0, 200)}")`;
    else if (element instanceof HTMLAnchorElement && label.length > 15 && element.href.startsWith("http")) state = `→ ${element.href.split("/ref=")[0].slice(0, 160)}`;
    lines.push(`[${number}] ${element.getAttribute("role") ?? element.tagName.toLowerCase()} ${label} ${state}`.trimEnd());
  }
  const main = document.querySelector<HTMLElement>("main,[role=main]") ?? document.body;
  const text = main.innerText.replace(/\n\s*\n+/g, "\n");
  const start = scrollY > 0 ? Math.floor((scrollY / document.documentElement.scrollHeight) * text.length) : 0;
  return `URL: ${location.href}\nTitle: ${document.title}\n\nThings you can use:\n${lines.join("\n")}\n\nText from here on${start ? " (scrolled)" : ""}:\n${text.slice(start, start + maxText)}`;
}, { maxElements: MAX_ELEMENTS, maxText: MAX_TEXT });

export const find = (page: Page, number: unknown) => {
  if (!Number.isInteger(number)) throw new Error("Give the element's number");
  return page.locator(`[data-bhai="${number}"]`);
};

/** Brings a field to the middle, so anyone watching sees it being filled in. */
export const show = (page: Page, number: unknown) => find(page, number).evaluate((element) => element.scrollIntoView({ block: "center" }), undefined, { timeout: 4000 });

export const factsAbout = (page: Page, number: unknown): Promise<ElementFacts> => find(page, number).evaluate((element) => {
  const field = element as HTMLInputElement;
  const form = field.form ?? element.closest("form");
  const fields = form ? [...form.elements].filter((item) => item.matches("input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset]),select,textarea")) : [];
  const isSearch = Boolean(form && (form.matches("[role=search]") || form.querySelector("input[type=search],input[name=q],[role=searchbox]")) && fields.length <= 4 && !form.querySelector("textarea,input[type=password],input[type=email],input[type=tel]"));
  const role = element.getAttribute("role");
  return {
    tag: role === "button" ? "button" : element.tagName.toLowerCase(),
    type: role === "checkbox" ? "checkbox" : (field.type ?? ""),
    label: (field.labels?.[0]?.innerText || element.getAttribute("aria-label") || (element as HTMLElement).innerText || (field.type === "submit" ? field.value : "") || field.placeholder || field.name || "").replace(/\s+/g, " ").trim().slice(0, 100),
    form: form ? { isSearch, fields: fields.length } : null,
  };
}, undefined, { timeout: 4000 });
