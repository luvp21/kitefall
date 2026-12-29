import type { ReactNode } from "react";
import type { FigureName } from "@/components/Figure";
import { SITE } from "./site";

type InstallStep = { id: string; title: string; text: ReactNode; lines?: string[]; figure: FigureName };
export const STEPS: InstallStep[] = [
  { id: "key", title: "Make a Sarvam key", figure: "vault", text: <>Kitefall thinks and speaks with Sarvam. Make a key in the <a href="https://indus.sarvam.ai/key-management">Sarvam dashboard</a> and copy it. It will only be kept on your laptop.</> },
  { id: "install", title: "Install Kitefall", figure: "exploded", text: <>Paste this into a terminal. It lists what it will add, asks before it starts, then asks for your key. A Mac needs <a href="https://brew.sh">Homebrew</a> first, and Ubuntu needs git: <code>sudo apt install git</code>.</>, lines: [`git clone ${SITE.repo}`, "kitefall/install.sh"] },
  { id: "start", title: "Start it", figure: "terminal", text: <>The board opens by itself at <a href="http://127.0.0.1:4747">127.0.0.1:4747</a>. Later, type <code>kitefall update</code> to get the newest version.</>, lines: ["kitefall"] },
  { id: "panel", title: "Add the side panel", figure: "laptop", text: <>Open <code>chrome://extensions</code>, turn on Developer mode, choose Load unpacked and pick <code>agent/extension</code> in the <code>kitefall</code> folder. Then press <kbd>Alt</kbd> <kbd>B</kbd> on any page, or <kbd>Option</kbd> <kbd>B</kbd> on a Mac.</> },
  { id: "chrome", title: "Let it use your logins", figure: "plug", text: <>Turn on “Use my signed-in Chrome” in the side panel, and Chrome asks you once. Jobs then open in their own tabs, on websites that already know you. Kitefall never types a password, and you can turn this off at any time.</> },
  { id: "phone", title: "Connect your phone", figure: "phone", text: <>In Telegram, send <code>/newbot</code> to <a href="https://t.me/BotFather">@BotFather</a>. Copy the token it gives you after <code>TELEGRAM_BOT_TOKEN=</code> in the <code>.env</code> file of the <code>kitefall</code> folder, and start Kitefall again. It shows a link: open it on your phone and press Start. For WhatsApp, <a href={`${SITE.repo}/tree/main/agent#whatsapp`}>follow these steps</a>.</> },
];
export const PROBLEMS: { what: string; fix: ReactNode }[] = [
  { what: "The installer stopped halfway", fix: <>It says why. Put that right and run <code>kitefall/install.sh</code> again. It only does what is still missing.</> },
  { what: "The terminal doesn’t know the word kitefall", fix: <>Open a new terminal, or type <code>kitefall/kitefall</code> where you installed it.</> },
  { what: "It says your Sarvam credits are used up", fix: <>Add credits in the <a href="https://indus.sarvam.ai/billing">Sarvam dashboard</a>, or type <code>kitefall key</code> to use another key. Then send the job again.</> },
  { what: "The board says Ubuntu is blocking the sandbox", fix: <>Run <code>kitefall/install.sh</code> again, then stop Kitefall with Ctrl C and start it again.</> },
  { what: "A shortcut does nothing", fix: <>Set it yourself at <code>chrome://extensions/shortcuts</code>.</> },
  { what: "Talking does nothing", fix: "Allow the microphone for the page, next to its address." },
];
export const CONTENTS = [...STEPS.map(({ id, title }) => ({ id, label: title })), { id: "problems", label: "If something’s off" }];
