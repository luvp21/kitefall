// The job cards and voice input, shared by the board on the laptop and the side panel in Chrome.
const LOG_LINES = 14;
const PICTURE_EVERY_MS = 700;
const MAX_RECORDING_MS = 28_000;
const RECONNECT_MS = 1500;
const STAMPS = { done: "Ho gaya", failed: "Nahi hua", stopped: "Roka" };
const BASE = location.protocol === "chrome-extension:" ? "http://127.0.0.1:4747" : "";

export function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export async function post(path, body, type = "application/json") {
  const response = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": type }, body: type === "application/json" ? JSON.stringify(body) : body })
    .catch(() => { throw new Error("Bhai chal nahi raha. Pehle laptop pe use chalu karo."); });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function clock({ startedAt, endedAt }) {
  if (!startedAt) return "Line mein";
  const seconds = Math.max(0, Math.round(((endedAt ?? Date.now()) - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function askBox({ id, question }, attempt) {
  const box = make("div", "ask");
  const reply = (answer) => attempt(() => post("/api/answer", { id, answer }));
  box.append(make("p", "", question.kind === "approve" ? `${question.text}. Kar doon?` : question.text));
  if (question.kind === "question") {
    const form = make("form");
    const input = make("input");
    input.setAttribute("aria-label", "Jawab");
    form.append(input, make("button", "", "Batao"));
    form.addEventListener("submit", (event) => { event.preventDefault(); if (input.value.trim()) reply(input.value); });
    box.append(form);
    return box;
  }
  const buttons = make("div");
  for (const [text, answer, style] of [[question.kind === "approve" ? "Haan, kar do" : "Ho gaya", "yes", ""], ["Nahi", "no", "no"]]) {
    const button = make("button", style, text);
    button.type = "button";
    button.addEventListener("click", () => reply(answer));
    buttons.append(button);
  }
  box.append(buttons);
  return box;
}

/** Draws one card per job and keeps it up to date. */
export function createBoard(board, { say, onDraw = () => {} }) {
  const cards = new Map();
  const attempt = (work) => work().catch((cause) => say(cause.message || "Kuch gadbad ho gayi."));

  function createCard(task) {
    const root = make("article", "job");
    const head = make("header");
    const side = make("div");
    const time = make("span", "time");
    const stop = make("button", "stop", "Roko");
    stop.type = "button";
    stop.addEventListener("click", () => attempt(() => post("/api/stop", { id: task.id })));
    side.append(time, " ", stop);
    head.append(make("h3", "", task.title), side);
    const view = make("div", "view");
    const picture = make("img");
    picture.alt = "";
    picture.hidden = true;
    const log = make("ul", "log");
    view.append(picture, log);
    const foot = make("footer");
    root.append(head, view, foot);
    board.append(root);
    return { root, time, stop, view, picture, log, foot, task, shown: "" };
  }

  function draw(card, task) {
    card.task = task;
    const { root, stop, view, log, foot, time } = card;
    const isOver = task.status in STAMPS;
    root.className = `job ${task.status}`;
    stop.hidden = isOver;
    time.textContent = clock(task);
    log.replaceChildren(...task.steps.slice(-LOG_LINES).map(({ text }) => make("li", "", text)));

    if (isOver && task.result) {
      const files = task.result.files.length > 0 ? [make("p", "files", `Files: ${task.result.files.join(", ")}`)] : [];
      foot.replaceChildren(make("p", "result", task.result.summary), ...files);
    } else {
      const now = make("p", "now");
      if (task.status === "working") now.append(make("span", "pen"));
      now.append(task.steps.at(-1)?.text ?? (task.status === "queued" ? "Baari aane wali hai" : "Soch raha hoon"));
      foot.replaceChildren(now);
    }

    // The stamp and the question are only redrawn when they change, so typing isn't lost and animations play once.
    const shown = isOver ? task.status : JSON.stringify(task.question);
    if (shown === card.shown) return;
    card.shown = shown;
    root.querySelector(".ask")?.remove();
    view.querySelector(".stamp")?.remove();
    if (isOver) view.append(make("p", "stamp", STAMPS[task.status]));
    else if (task.question) root.append(askBox(task, attempt));
    if (task.question) root.scrollIntoView({ block: "nearest" });
  }

  setInterval(() => { for (const { time, task } of cards.values()) time.textContent = clock(task); }, 500);

  return {
    show(tasks) {
      const ids = new Set(tasks.map(({ id }) => id));
      for (const [id, { root }] of cards) if (!ids.has(id)) { root.remove(); cards.delete(id); }
      for (const task of tasks) {
        if (!cards.has(task.id)) cards.set(task.id, createCard(task));
        draw(cards.get(task.id), task);
      }
      onDraw(tasks);
    },
    /** Shows each job's Chrome window live. */
    async watchPictures() {
      const active = [...cards.values()].filter(({ task }) => task.status === "working" || task.status === "waiting");
      await Promise.all(active.map(async ({ task, picture, log }) => {
        const response = await fetch(`${BASE}/api/shot?id=${task.id}`).catch(() => null);
        if (response?.status !== 200) return;
        const old = picture.src;
        picture.src = URL.createObjectURL(await response.blob());
        picture.hidden = false;
        log.hidden = true;
        if (old) URL.revokeObjectURL(old);
      }));
      setTimeout(() => void this.watchPictures(), PICTURE_EVERY_MS);
    },
  };
}

/** Stays connected to the agent, and connects again by itself if it was restarted. */
export async function listenToAgent(given) {
  const { panel, onTasks, onMachine, onOrder, onLost, onFound } = given;
  const again = () => { onLost(); setTimeout(() => void listenToAgent(given), RECONNECT_MS); };
  const ticket = panel ? await post("/api/panel", { panel }).then((data) => data.ticket, () => null) : "";
  if (ticket === null) { again(); return; }
  const events = new EventSource(`${BASE}/api/events${ticket ? `?ticket=${ticket}` : ""}`);
  const on = (name, handle) => { if (handle) events.addEventListener(name, ({ data }) => handle(JSON.parse(data))); };
  on("tasks", onTasks);
  on("machine", onMachine);
  on("order", onOrder);
  events.addEventListener("error", () => { events.close(); again(); });
  events.addEventListener("open", onFound);
}

/** Press to talk, press again to send. Resolves each recording to its words. */
export function createMic(button, { say, onHeard }) {
  const word = button.querySelector("span");
  let recorder = null;

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const parts = [];
    const current = new MediaRecorder(stream);
    recorder = current;
    current.addEventListener("dataavailable", ({ data }) => parts.push(data));
    current.addEventListener("stop", async () => {
      stream.getTracks().forEach((track) => track.stop());
      button.setAttribute("aria-pressed", "false");
      word.textContent = "Bolo";
      recorder = null;
      say("Samajh raha hoon…");
      const type = current.mimeType.split(";")[0];
      try {
        const { heard } = await post("/api/listen", new Blob(parts, { type }), type);
        if (heard) await onHeard(heard);
        else say("Kuch sunai nahi diya. Ek baar phir bolo.");
      } catch (cause) {
        say(cause.message);
      }
    });
    current.start();
    button.setAttribute("aria-pressed", "true");
    word.textContent = "Bas";
    say("Sun raha hoon. Sab ek saath bol do.");
    setTimeout(() => { if (current.state === "recording") current.stop(); }, MAX_RECORDING_MS);
  }

  return { toggle: async () => { if (recorder) recorder.stop(); else await start(); } };
}
