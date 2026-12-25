import { exploded, laptop, padlock, plug, terminal, vault } from "@lucasmarkes/hairline";
import { flyKite } from "./kite";
import { runs } from "./runs";
import { drawSky } from "./sky";

const all = <T extends HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Films play only while they can be seen, and stay paused once someone pauses them. */
function watchFilm(video: HTMLVideoElement) {
  const button = video.parentElement?.querySelector<HTMLButtonElement>("[data-pause]");
  let isHeld = isStill;
  let isSeen = false;
  const sync = () => {
    if (isSeen && !isHeld) void video.play().catch(() => { /* The browser is saving power, and the still picture stays. */ });
    else video.pause();
    if (!button) return;
    button.textContent = isHeld ? "Play" : "Pause";
    button.toggleAttribute("data-held", isHeld);
  };
  button?.addEventListener("click", () => { isHeld = !isHeld; sync(); });
  new IntersectionObserver(([entry]) => { isSeen = entry.isIntersecting; sync(); }, { threshold: 0.25 }).observe(video);
}

/** The spoken note: each part of the sentence shows the job it became. */
function switchJobs(area: HTMLElement) {
  const tabs = [...area.querySelectorAll<HTMLAnchorElement>("[role=tab]")];
  const [video, caption, panel] = [area.querySelector("video"), area.querySelector("[data-caption]"), area.querySelector("#film")];
  if (!video || !caption || !panel) return;
  function show(index: number) {
    const { film, title, result, seconds } = runs[index];
    tabs.forEach((tab, at) => { tab.setAttribute("aria-selected", String(at === index)); tab.tabIndex = at === index ? 0 : -1; });
    panel!.setAttribute("aria-labelledby", tabs[index].id);
    if (!video!.src.endsWith(`/${film}.webm`)) {
      const wasPlaying = !video!.paused;
      video!.poster = `/films/${film}.webp`;
      video!.src = `/films/${film}.webm`;
      if (wasPlaying) void video!.play().catch(() => { /* Paused again before it could start. */ });
    }
    const name = document.createElement("b");
    name.textContent = `${title}, ${clock(seconds)}. `;
    caption!.replaceChildren(name, result);
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", (event) => { event.preventDefault(); show(index); });
    tab.addEventListener("keydown", (event) => {
      const { key } = event;
      if (key === " ") { event.preventDefault(); show(index); return; }
      const next = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key];
      if (!next) return;
      event.preventDefault();
      const to = (index + next + tabs.length) % tabs.length;
      show(to);
      tabs[to].focus();
    });
  });
  show(0);
}

function make(tag: string, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}
function drawRun({ film, title, result, seconds, steps }: (typeof runs)[number]) {
  const run = make("article", "run");
  const frame = make("div", "film__frame");
  frame.dataset.slot = film;
  frame.dataset.kind = "product";
  const video = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "metadata", poster: `/films/${film}.webp`, src: `/films/${film}.webm`, width: 1200, height: 640 });
  video.setAttribute("aria-label", `${title}: the job’s Chrome window, sped up`);
  const pause = make("button", "pause", "Pause") as HTMLButtonElement;
  pause.type = "button";
  pause.dataset.pause = "";
  frame.append(video, pause);
  const text = make("div");
  const list = make("details");
  const lines = make("ol");
  lines.append(...steps.map(([at, step]) => { const line = make("li"); line.append(make("span", "", step), make("time", "", clock(at))); return line; }));
  list.append(make("summary", "", `See all ${steps.length} steps`), lines);
  text.append(make("h2", "", title), make("p", "took", `Took ${clock(seconds)}`), make("p", "result", result), list);
  run.append(frame, text);
  return run;
}

function addCopy(block: HTMLElement) {
  const code = block.querySelector("code");
  if (!code) return;
  const text = code.textContent ?? "";
  code.replaceChildren(...text.split("\n").map((line) => make("span", "", line)));
  const button = make("button", "copy", "Copy") as HTMLButtonElement;
  button.type = "button";
  button.addEventListener("click", async () => {
    const isCopied = await navigator.clipboard.writeText(text).then(() => true, () => false);
    button.textContent = isCopied ? "Copied" : "Select it";
    setTimeout(() => { button.textContent = "Copy"; }, 1600);
  });
  block.append(button);
}

const FIGURES = { padlock, plug, terminal, vault, exploded, "exploded-panel": laptop };
all("[data-runs]").forEach((area) => area.append(...runs.map(drawRun)));
all<HTMLCanvasElement>("[data-sky]").forEach(drawSky);
all("[data-flight]").forEach(flyKite);
all("[data-switch]").forEach(switchJobs);
all<HTMLVideoElement>("video").forEach(watchFilm);
all("[data-copy]").forEach(addCopy);
all("[data-figure]").forEach((element) => FIGURES[element.dataset.figure as keyof typeof FIGURES]?.(element, { theme: "light" }));
