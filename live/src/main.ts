import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { createLimit } from "../../server/src/limits.ts";
import { createApi } from "./api.ts";
import { startKitefall } from "./kitefall.ts";
import { createVisits } from "./visits.ts";
import { openWaitlist, tellInTelegram } from "./waitlist.ts";

const MINUTE = 60_000;
const SWEEPS_EVERY_MS = 10_000;
const TELLS_EVERY_MS = 5 * MINUTE;
const KEPT = join(homedir(), ".cache");

const { data: env, error } = z.object({
  SARVAM_API_KEY: z.string().trim().min(1), LIVE_PORT: z.coerce.number().default(4700), LIVE_PLACES: z.coerce.number().int().min(1).default(2),
  LIVE_FOLDER: z.string().default(join(KEPT, "kitefall-live")),
  LIVE_KEY: z.string().regex(/^[\w-]{8,64}$/).optional(), LIVE_WAITLIST: z.string().default(join(KEPT, "kitefall-waitlist.json")),
  WAITLIST_BOT_TOKEN: z.string().optional(), WAITLIST_CHAT: z.string().optional(),
}).safeParse(process.env);
if (!env) { console.error(`Missing or wrong in the settings: ${error.issues.map(({ path }) => path.join(".")).join(", ")}`); process.exit(1); }

process.umask(0o077);
// Whatever a crash left behind belongs to visits that are over.
await rm(env.LIVE_FOLDER, { recursive: true, force: true });
const visits = createVisits({ start: (on) => startKitefall(env.LIVE_FOLDER, on), most: env.LIVE_PLACES });
const newcomers = createLimit(5, 10 * MINUTE);
const askers = createLimit(8, 10 * MINUTE);
const tell = env.WAITLIST_BOT_TOKEN && env.WAITLIST_CHAT ? tellInTelegram(env.WAITLIST_BOT_TOKEN, env.WAITLIST_CHAT) : undefined;
const waitlist = await openWaitlist(env.LIVE_WAITLIST, { tell });
const api = createApi({ visits, newcomers, key: env.LIVE_KEY, waitlist, askers });
api.listen(env.LIVE_PORT, "127.0.0.1", () => console.log(`The live version is on port ${env.LIVE_PORT}, with ${env.LIVE_PLACES} places, ${env.LIVE_KEY ? "for people with the link" : "open to everyone"}.`));
const sweeping = setInterval(() => { newcomers.tidy(); askers.tidy(); void visits.sweep(); }, SWEEPS_EVERY_MS);
void waitlist.tellAll();
const telling = setInterval(() => void waitlist.tellAll(), TELLS_EVERY_MS);

async function stop() {
  clearInterval(sweeping);
  clearInterval(telling);
  api.close();
  await visits.endAll();
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
