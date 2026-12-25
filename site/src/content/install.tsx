import type { ReactNode } from "react";
import type { FigureName } from "@/components/Figure";
import { SITE } from "./site";

type InstallStep = { id: string; title: string; text: ReactNode; lines?: string[]; figure: FigureName };
export const STEPS: InstallStep[] = [
  { id: "basics", title: "Get the basics", figure: "plug", text: <>Install <a href="https://nodejs.org/en/download">Node.js 24</a> and <a href="https://www.google.com/chrome/">Google Chrome</a>. On a Mac, that is all. Ubuntu also needs Bubblewrap, which makes the sandbox.</>, lines: ["sudo apt install git bubblewrap apparmor-profiles"] },
  { id: "sandbox", title: "Allow the sandbox", figure: "padlock", text: "Ubuntu only. A Mac has its own sandbox, so skip this there. Ubuntu 24.04 and later block sandboxes until you allow Bubblewrap. This turns on the rule Ubuntu ships for it.", lines: ["sudo cp /usr/share/apparmor/extra-profiles/bwrap-userns-restrict /etc/apparmor.d/", "sudo apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict"] },
  { id: "download", title: "Download Kitefall", figure: "exploded", text: "This also builds its app and side panel.", lines: [`git clone ${SITE.repo} kitefall`, "cd kitefall/studio", "npm install", "npm run build"] },
  { id: "key", title: "Add your Sarvam key", figure: "vault", text: <>Make a key in the <a href="https://indus.sarvam.ai/key-management">Sarvam dashboard</a>, then put it after <code>SARVAM_API_KEY=</code> in the file that opens. It stays on your laptop.</>, lines: ["cd ..", "cp .env.example .env", "nano .env"] },
  { id: "start", title: "Start it", figure: "terminal", text: <>Leave this running, then open <a href="http://127.0.0.1:4747">127.0.0.1:4747</a>.</>, lines: ["cd agent", "npm install", "npm start"] },
  { id: "panel", title: "Add the side panel", figure: "laptop", text: <>Open <code>chrome://extensions</code>, turn on Developer mode, choose Load unpacked and pick the <code>agent/extension</code> folder. Then press <kbd>Alt</kbd> <kbd>B</kbd> on any page, or <kbd>Option</kbd> <kbd>B</kbd> on a Mac.</> },
];
export const PROBLEMS: { what: string; fix: ReactNode }[] = [
  { what: "The board says Ubuntu is blocking the sandbox", fix: <>Do <a href="#sandbox">Allow the sandbox</a>, then stop Kitefall with Ctrl C and start it again.</> },
  { what: "A shortcut does nothing", fix: <>Set it yourself at <code>chrome://extensions/shortcuts</code>.</> },
  { what: "Talking does nothing", fix: "Allow the microphone for the page, next to its address." },
];
export const CONTENTS = [...STEPS.map(({ id, title }) => ({ id, label: title })), { id: "problems", label: "If something’s off" }];
