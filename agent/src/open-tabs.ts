import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import { isMac } from "./system.ts";

const PAUSE_MS = 700;
const SECRETS = /^(SARVAM|SERPAPI|TELEGRAM|TWILIO|WHATSAPP)_/;
type Launch = { program: string; args: string[] };

/** Browsers that take many addresses at once. The Chrome family puts them in a new window, in order. */
const CHROMES = ["google-chrome", "brave-browser", "microsoft-edge", "chromium"];
export function launchesFor(urls: readonly string[], browser: string, onMac = isMac): Launch[] {
  if (onMac) return [{ program: "open", args: ["-na", "Google Chrome", "--args", "--new-window", ...urls] }];
  const name = CHROMES.find((known) => browser.startsWith(known));
  if (name) return [{ program: name, args: ["--new-window", ...urls] }];
  if (browser.startsWith("firefox")) return [{ program: "firefox", args: [...urls] }];
  return urls.map((url) => ({ program: "xdg-open", args: [url] }));
}

/** Programs the user sees run as their own, and never get Kitefall's keys. */
export const withoutKeys = (env: NodeJS.ProcessEnv) => Object.fromEntries(Object.entries(env).filter(([name]) => !SECRETS.test(name)));

const start = ({ program, args }: Launch) => new Promise<void>((done, fail) => {
  const child = spawn(program, args, { detached: true, stdio: "ignore", env: withoutKeys(process.env) });
  child.once("error", fail);
  child.once("spawn", () => { child.unref(); done(); });
});

async function usualBrowser(): Promise<string> {
  if (isMac) return "";
  const child = spawn("xdg-settings", ["get", "default-web-browser"], { stdio: ["ignore", "pipe", "ignore"] });
  const failed = new Promise<string>((done) => child.once("error", () => done("")));
  return (await Promise.race([text(child.stdout), failed])).trim();
}

/** Opens pages in the user's own browser, side by side in this order. */
export async function openTabs(urls: readonly string[]): Promise<void> {
  const launches = launchesFor(urls, process.env.KITEFALL_BROWSER ?? await usualBrowser());
  for (const [index, launch] of launches.entries()) {
    // One at a time, or a slow browser would shuffle them.
    if (index > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
    await start(launch);
  }
}
/** Opens a page in the user's everyday Chrome, which may not be the browser that opens links. */
export const openInChrome = (url: string) => start(launchesFor([url], process.env.KITEFALL_BROWSER ?? CHROMES[0])[0]);
