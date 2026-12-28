import { randomBytes } from "node:crypto";
import { type Job, type Task, jobOf } from "./job.ts";
import type { Kitefall, Phone } from "./kitefall.ts";

const MINUTE = 60_000;
export const VISIT_MS = 30 * MINUTE;
/** Nobody has the page open, no phone is connected and no job is going on, so someone else may have the place. */
export const LEFT_AFTER_MS = 2 * MINUTE;
export const MOST_TASKS = 6;

export type State = { jobs: Job[]; phone: Phone; endsAt: number; tasksLeft: number };
const isGoing = ({ status }: Job) => status === "queued" || status === "working";
type Start = (on: { onTasks: (tasks: readonly Task[]) => void; onPhone: (phone: Partial<Phone>) => void; onGone: () => void }) => Promise<Kitefall>;
type Options = { start: Start; most: number; now?: () => number };
export type Visit = {
  key: string; kitefall: Kitefall; state: () => State;
  /** Calls back with every change, and with null when it is over. Returns a way to stop. */
  watch: (tell: (state: State | null) => void) => () => void;
  /** Someone just asked for something, so they are still here. */
  touch: () => void;
  /** False once this visitor has had their share. */
  takeTask: () => boolean; giveBack: () => void;
};
type Kept = Visit & { close: () => void; isLeft: () => boolean };

export class Full extends Error {
  readonly freeAt: number;
  constructor(freeAt: number) { super("Every place is taken"); this.freeAt = freeAt; }
}

/** Everyone who is trying Kitefall right now. Nobody can reach another visit without its key. */
export function createVisits({ start, most, now = Date.now }: Options) {
  let visits: ReadonlyMap<string, Kept> = new Map();
  let coming = 0;

  async function begin(): Promise<Visit> {
    if (visits.size + coming >= most) throw new Full(Math.min(now() + VISIT_MS, ...[...visits.values()].map((visit) => visit.state().endsAt)));
    coming += 1;
    try { return await open(); } finally { coming -= 1; }
  }
  async function open(): Promise<Visit> {
    const key = randomBytes(24).toString("base64url");
    const endsAt = now() + VISIT_MS;
    let jobs: Job[] = [];
    let phone: Phone = { link: null, isConnected: false };
    let tasksLeft = MOST_TASKS;
    let watchers: ReadonlySet<(state: State | null) => void> = new Set();
    let lastSeen = now();
    const state = (): State => ({ jobs, phone, endsAt, tasksLeft });
    const tell = () => { for (const watcher of watchers) watcher(state()); };
    const kitefall = await start({
      // News starts the clock again, so an answer waits for whoever looked away while the job was going on.
      onTasks: (tasks) => { lastSeen = now(); jobs = tasks.map((task) => jobOf(task, jobs.find(({ id }) => id === task.id))); tell(); },
      onPhone: (news) => { phone = { ...phone, ...news }; tell(); },
      onGone: () => { console.error("A visit ended because its Kitefall stopped by itself"); void end(key); },
    });
    const visit: Kept = {
      key, kitefall, state,
      watch(watcher) {
        watchers = new Set([...watchers, watcher]);
        watcher(state());
        return () => { watchers = new Set([...watchers].filter((one) => one !== watcher)); lastSeen = now(); };
      },
      touch() { lastSeen = now(); },
      takeTask() { if (tasksLeft === 0) return false; tasksLeft -= 1; tell(); return true; },
      giveBack() { tasksLeft += 1; tell(); },
      close() { const last = watchers; watchers = new Set(); for (const watcher of last) watcher(null); },
      isLeft: () => watchers.size === 0 && !jobs.some(isGoing) && !phone.isConnected && now() - lastSeen > LEFT_AFTER_MS,
    };
    visits = new Map(visits).set(key, visit);
    return visit;
  }
  /** Stops everything of this visit and erases it. */
  async function end(key: string) {
    const visit = visits.get(key);
    if (!visit) return;
    visits = new Map([...visits].filter(([other]) => other !== key));
    visit.close();
    await visit.kitefall.stop().catch((cause: Error) => console.error("A visit was not erased:", cause.message));
  }
  return {
    begin, end,
    get(key: string | undefined): Visit | null {
      const visit = key ? visits.get(key) ?? null : null;
      visit?.touch();
      return visit;
    },
    /** Ends what is over, and what nobody is looking at any more. */
    sweep: () => Promise.all([...visits.values()].filter((visit) => visit.state().endsAt <= now() || visit.isLeft()).map(({ key }) => end(key))),
    endAll: () => Promise.all([...visits.keys()].map(end)),
    size: () => visits.size,
  };
}
export type Visits = ReturnType<typeof createVisits>;
