import "@fontsource-variable/anek-latin/index.css";
import "@fontsource-variable/anek-devanagari/index.css";
import "../shared/base.css";
import "./panel.css";

const said = document.getElementById("said");
const button = document.getElementById("allow");
button?.addEventListener("click", async () => {
  if (!said) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    said.textContent = "That’s it. Close this tab and talk from the side panel.";
    button.remove();
  } catch {
    said.textContent = "The microphone is blocked. Open the icon next to the address, allow it, then press the button again.";
  }
});
