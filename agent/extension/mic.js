const note = document.getElementById("note2");
document.getElementById("allow").addEventListener("click", async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    note.textContent = "Ho gaya. Ye tab band karo aur side panel mein bolo.";
  } catch {
    note.textContent = "Mic block hai. Address bar ke paas wale icon se allow karo, phir dobara dabao.";
  }
});
