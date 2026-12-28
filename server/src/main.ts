import { z } from "zod";
import { DISCONNECT, createApi } from "./api.ts";
import { createDesk } from "./desk.ts";
import { createHelper } from "./helper.ts";
import { createLimit } from "./limits.ts";
import { createPresence } from "./presence.ts";
import { createSeal } from "./seal.ts";
import { openStore } from "./store.ts";
import { HOLD_S, createTelegram } from "./telegram.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const REMIND_EVERY_MS = 5000;
const SHORTEST_PAUSE_MS = 1000;
const LONGEST_PAUSE_MS = 30_000;
const COMMANDS = [{ command: "status", description: "See what is going on, or what waits for your laptop" }, DISCONNECT];

const { data: env, error } = z.object({
  TELEGRAM_BOT_TOKEN: z.string().trim().min(1), KITEFALL_SECRET: z.string().trim().min(32),
  KITEFALL_DATABASE: z.string().default("kitefall.db"), PORT: z.coerce.number().default(3010), TELEGRAM_API: z.string().optional(), SARVAM_API_KEY: z.string().trim().optional(),
}).safeParse(process.env);
if (!env) { console.error(`Missing or wrong in the settings: ${error.issues.map(({ path }) => path.join(".")).join(", ")}`); process.exit(1); }

// The database holds what people wrote, so only this user may read it.
process.umask(0o077);
const seal = createSeal(env.KITEFALL_SECRET);
const store = openStore(env.KITEFALL_DATABASE, seal);
const telegram = createTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_API);
const presence = createPresence();
const strangers = createLimit(1, HOUR);
const limits = { newcomers: createLimit(10, 6 * MINUTE), guesses: createLimit(20, 5000), sends: createLimit(40, 350) };
const helps = createLimit(12, 5000);
const helper = env.SARVAM_API_KEY ? createHelper({ store, limit: helps }) : undefined;
if (!helper) console.log("There is no Sarvam key, so lists and reminders wait for the laptop like everything else.");
const desk = createDesk({ store, telegram, presence, strangers, helper });
const stopping = new AbortController();

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Asks again until it works, waiting longer each time. */
async function until<Result>(work: () => Promise<Result>): Promise<Result | null> {
  for (let ms = SHORTEST_PAUSE_MS; !stopping.signal.aborted; ms = Math.min(ms * 2, LONGEST_PAUSE_MS)) {
    try { return await work(); }
    catch (cause) { if (!stopping.signal.aborted) { console.error(`${(cause as Error).message}. Trying again in ${ms / 1000} s.`); await pause(ms); } }
  }
  return null;
}

const bot = await until(async () => z.object({ username: z.string() }).parse(await telegram.call("getMe")));
if (!bot) process.exit(0);
await telegram.call("setMyCommands", { commands: COMMANDS }).catch((cause) => console.warn("The bot's menu was not set:", cause.message));
const api = createApi({ store, seal, telegram, presence, desk, botName: bot.username, limits });
api.listen(env.PORT, "127.0.0.1", () => console.log(`@${bot.username} is listening. Laptops connect on port ${env.PORT}.`));

const tidying = setInterval(() => { for (const limit of [strangers, helps, ...Object.values(limits)]) limit.tidy(); }, 10 * MINUTE);
let isReminding = false;
const reminding = setInterval(() => {
  if (isReminding) return;
  isReminding = true;
  void desk.remind().catch((cause) => console.error("Reminders could not be sent:", cause.message)).finally(() => { isReminding = false; });
}, REMIND_EVERY_MS);
const sweeping = setInterval(() => desk.sweep(), HOUR);
function stop() {
  if (stopping.signal.aborted) return;
  stopping.abort();
  clearInterval(tidying); clearInterval(sweeping); clearInterval(reminding);
  desk.stop();
  presence.wakeAll();
  api.close();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

while (!stopping.signal.aborted) {
  const news = await until(async () => z.array(z.unknown()).parse(await telegram.call("getUpdates", { offset: store.next(), timeout: HOLD_S, allowed_updates: ["message", "callback_query"] }, stopping.signal)));
  if (news?.length) desk.take(news);
}
await pause(300);
api.closeAllConnections();
store.close();
