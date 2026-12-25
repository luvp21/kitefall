const $ = (id) => document.getElementById(id);
const board = $("board");
const LOG_LINES = 14;
const MAX_RECORDING_MS = 28_000;
const STAMPS = { done: "Ho gaya", failed: "Nahi hua", stopped: "Roka" };
const cards = new Map();

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

async function post(path, body, type = "application/json") {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body: type === "application/json" ? JSON.stringify(body) : body });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

const say = (text) => { $("note").textContent = text; };
const attempt = (work) => work().catch((cause) => { console.error(cause); say(cause.message || "Kuch gadbad ho gayi."); });

function clock({ startedAt, endedAt }) {
  if (!startedAt) return "Line mein";
  const seconds = Math.max(0, Math.round(((endedAt ?? Date.now()) - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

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

function askBox({ id, question }) {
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

function draw(card, task) {
  card.task = task;
  const { root, stop, view, log, foot } = card;
  const isOver = task.status in STAMPS;
  root.className = `job ${task.status}`;
  stop.hidden = isOver;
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
  else if (task.question) root.append(askBox(task));
}

function drawBoard(tasks) {
  $("empty").hidden = tasks.length > 0;
  const ids = new Set(tasks.map(({ id }) => id));
  for (const [id, { root }] of cards) if (!ids.has(id)) { root.remove(); cards.delete(id); }
  for (const task of tasks) {
    if (!cards.has(task.id)) cards.set(task.id, createCard(task));
    draw(cards.get(task.id), task);
  }
}

async function refreshPictures() {
  await Promise.all([...cards.values()].filter(({ task }) => task.status === "working" || task.status === "waiting").map(async ({ task, picture, log }) => {
    const response = await fetch(`/api/shot?id=${task.id}`).catch(() => null);
    if (response?.status !== 200) return;
    const old = picture.src;
    picture.src = URL.createObjectURL(await response.blob());
    picture.hidden = false;
    log.hidden = true;
    if (old) URL.revokeObjectURL(old);
  }));
  setTimeout(refreshPictures, 700);
}

const history = [];
function drawMachine({ cpu, memoryGb, totalGb }) {
  $("cpu").textContent = `${cpu}%`;
  $("memory").textContent = memoryGb;
  $("total").textContent = `/ ${totalGb} GB RAM`;
  history.push(cpu);
  if (history.length > 60) history.shift();
  const canvas = $("graph");
  const pen = canvas.getContext("2d");
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#f3c64b";
  history.forEach((value, index) => { const height = Math.max(2, (value / 100) * canvas.height); pen.fillRect(canvas.width - (history.length - index) * 4, canvas.height - height, 3, height); });
}

let recorder = null;
async function record() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => { throw new Error("Mic allow karo, phir bolo."); });
  const parts = [];
  recorder = new MediaRecorder(stream);
  recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
  recorder.addEventListener("stop", () => {
    stream.getTracks().forEach((track) => track.stop());
    $("mic").setAttribute("aria-pressed", "false");
    $("mic").querySelector("span").textContent = "Bolo";
    const type = recorder.mimeType.split(";")[0];
    recorder = null;
    say("Samajh raha hoon…");
    void attempt(async () => showHeard(await post("/api/voice", new Blob(parts, { type }), type)));
  });
  recorder.start();
  $("mic").setAttribute("aria-pressed", "true");
  $("mic").querySelector("span").textContent = "Bas";
  say("Sun raha hoon. Sab ek saath bol do.");
  const started = recorder;
  setTimeout(() => { if (started.state === "recording") started.stop(); }, MAX_RECORDING_MS);
}

function showHeard({ heard, added }) {
  say(added > 0 ? "" : heard ? `Suna: "${heard}". Ismein koi kaam nahi mila.` : "Kuch sunai nahi diya. Ek baar phir bolo.");
}

$("mic").addEventListener("click", () => { if (recorder) recorder.stop(); else void attempt(record); });
$("orders").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  say("Samajh raha hoon…");
  void attempt(async () => { showHeard(await post("/api/tasks", { text })); $("message").value = ""; });
});

const events = new EventSource("/api/events");
events.addEventListener("tasks", ({ data }) => drawBoard(JSON.parse(data)));
events.addEventListener("machine", ({ data }) => drawMachine(JSON.parse(data)));
events.addEventListener("error", () => say("Bhai se connection toot gaya. Program chal raha hai?"));
events.addEventListener("open", () => { if ($("note").textContent.startsWith("Bhai se")) say(""); });
setInterval(() => { for (const { time, task } of cards.values()) time.textContent = clock(task); }, 500);
void refreshPictures();
