import { createBoard, createMic, listenToAgent, post } from "/board.js";

const $ = (id) => document.getElementById(id);
const LOST = "Bhai se connection toot gaya. Program chal raha hai?";
const say = (text) => { $("note").textContent = text; };
const board = createBoard($("board"), { say, onDraw: (tasks) => { $("empty").hidden = tasks.length > 0; } });

async function give(text) {
  const { added } = await post("/api/tasks", { text });
  say(added > 0 ? "" : `Suna: "${text}". Ismein koi kaam nahi mila.`);
}

const mic = createMic($("mic"), { say, onHeard: give });
$("mic").addEventListener("click", () => mic.toggle().catch(() => say("Mic allow karo, phir bolo.")));
$("orders").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  say("Samajh raha hoon…");
  try {
    await give(text);
    $("message").value = "";
  } catch (cause) {
    say(cause.message);
  }
});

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

void listenToAgent({
  onTasks: board.show, onMachine: drawMachine,
  onLost: () => say(LOST), onFound: () => { if ($("note").textContent === LOST) say(""); },
});
void board.watchPictures();
