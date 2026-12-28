import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { createLimit } from "../../server/src/limits.ts";
import { createApi } from "./api.ts";
import { startKitefall } from "./kitefall.ts";
import { createVisits } from "./visits.ts";

const MINUTE = 60_000;
const SWEEPS_EVERY_MS = 10_000;

const { data: env, error } = z.object({
  SARVAM_API_KEY: z.string().trim().min(1), LIVE_PORT: z.coerce.number().default(4700), LIVE_PLACES: z.coerce.number().int().min(1).default(2),
  LIVE_FOLDER: z.string().default(join(homedir(), ".cache", "kitefall-live")),
}).safeParse(process.env);
if (!env) { console.error(`Missing or wrong in the settings: ${error.issues.map(({ path }) => path.join(".")).join(", ")}`); process.exit(1); }

process.umask(0o077);
// Whatever a crash left behind belongs to visits that are over.
await rm(env.LIVE_FOLDER, { recursive: true, force: true });
const visits = createVisits({ start: (on) => startKitefall(env.LIVE_FOLDER, on), most: env.LIVE_PLACES });
const newcomers = createLimit(5, 10 * MINUTE);
const api = createApi({ visits, newcomers });
api.listen(env.LIVE_PORT, "127.0.0.1", () => console.log(`The live version is on port ${env.LIVE_PORT}, with ${env.LIVE_PLACES} places.`));
const sweeping = setInterval(() => { newcomers.tidy(); void visits.sweep(); }, SWEEPS_EVERY_MS);

async function stop() {
  clearInterval(sweeping);
  api.close();
  await visits.endAll();
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
