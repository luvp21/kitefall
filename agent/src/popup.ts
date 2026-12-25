import { spawn } from "node:child_process";
import { isMac } from "./system.ts";

export type Choice = { name: string; label: string };
/** A Mac's dialog has room for three buttons, and closes by itself after this many seconds. */
const MAC_BUTTONS = 3;
const MAC_SECONDS = 110;
/** The words are handed over separately, so nothing in a reminder can become part of the script. */
const MAC_SCRIPT = `on run argv
set picks to items 3 thru -1 of argv
set answer to display dialog (item 2 of argv) with title (item 1 of argv) buttons picks default button (count of picks) giving up after ${MAC_SECONDS}
if gave up of answer then return ""
return button returned of answer
end run`;
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function popupCommand(title: string, body: string, choices: readonly Choice[], onMac = isMac) {
  if (onMac) return { program: "/usr/bin/osascript", args: ["-e", MAC_SCRIPT, title, body, ...choices.slice(0, MAC_BUTTONS).map(({ label }) => label).reverse()] };
  return { program: "notify-send", args: ["-a", "Kitefall", "-u", "critical", ...choices.flatMap(({ name, label }) => ["-A", `${name}=${label}`]), "--", title, escape(body)] };
}

/** A question over whatever the user is doing. Resolves with what they picked, or null if they didn't. */
export function popUp(title: string, body: string, choices: readonly Choice[], signal: AbortSignal): Promise<string | null> {
  return new Promise((done) => {
    if (signal.aborted) { done(null); return; }
    const { program, args } = popupCommand(title, body, choices);
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "ignore"] });
    let output = "";
    // notify-send takes its message off the screen when it is interrupted.
    const stop = () => child.kill(isMac ? "SIGTERM" : "SIGINT");
    signal.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.on("error", (cause) => { console.warn("The pop-up could not be shown:", cause.message); done(null); });
    child.on("close", () => {
      signal.removeEventListener("abort", stop);
      const picked = output.trim();
      done(signal.aborted ? null : choices.find(({ name, label }) => picked === name || (isMac && picked === label))?.name ?? null);
    });
  });
}
