/** The part of a task that decides its kite. The agent and the board both use this file, so they always agree. */
export type Job = {
  id: string; title: string; status: "queued" | "working" | "waiting" | "done" | "failed" | "stopped"; putOffDays: number; stepDoneAt: number | null;
  addedAt: number; startedAt: number | null; endedAt: number | null; isRoutine: boolean; result: { yourStep?: { text: string; minutes: number } | null } | null;
};
/** Something that is off the user's mind. `yourMinutes` is an estimate, `tookMs` was measured. */
export type Kite = { id: string; title: string; cutAt: number; isYours: boolean; hungDays: number; tookMs: number; yourMinutes: number | null; isComeback: boolean };
/** Something that still hangs over them. */
export type Flying = { id: string; title: string; hungDays: number; isYours: boolean; minutes: number | null };
export type Goal = { goal: number; treat: string };
export type Cut = { kites: Kite[]; reached: Goal | null };

const DAY_MS = 86_400_000;
/** After this many days without a cut, the next one is a comeback. Quiet days are never mentioned and nothing is ever lost. */
const COMEBACK_DAYS = 3;
const UNKNOWN_MINUTES = 25;

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const hasOpenStep = ({ result, stepDoneAt }: Job) => Boolean(result?.yourStep) && stepDoneAt === null;
const hungFor = ({ putOffDays, addedAt }: Job, until: number) => putOffDays + Math.max(0, Math.floor((until - addedAt) / DAY_MS));
/** Kitefall only guesses the minutes of a job it never looked at, so those are left out. */
const minutesOf = ({ startedAt, result }: Job) => (startedAt === null ? null : result?.yourStep?.minutes ?? null);

/** Finished to the last step. What runs by itself every day was never put off, so it doesn't count. */
export const isCut = (job: Job) => job.status === "done" && job.endedAt !== null && !job.isRoutine && !hasOpenStep(job);

/** Everything that was finished, newest first. */
export function kitesOf(jobs: readonly Job[]): Kite[] {
  const cut = jobs.filter(isCut).map((job) => ({ job, cutAt: job.stepDoneAt ?? job.endedAt ?? job.addedAt })).sort((a, b) => a.cutAt - b.cutAt);
  return cut.map(({ job, cutAt }, index): Kite => {
    const before = cut[index - 1]?.cutAt;
    return {
      id: job.id, title: job.title, cutAt, isYours: job.stepDoneAt !== null, hungDays: hungFor(job, cutAt), tookMs: job.startedAt && job.endedAt ? job.endedAt - job.startedAt : 0,
      yourMinutes: job.stepDoneAt === null ? null : minutesOf(job), isComeback: before !== undefined && Math.round((startOfDay(cutAt) - startOfDay(before)) / DAY_MS) >= COMEBACK_DAYS,
    };
  }).reverse();
}

/** What is still open. The user's own come first, the shortest one on top, as a small start is the easiest one to make. */
export function flying(jobs: readonly Job[], now = Date.now()): Flying[] {
  const isOpen = (job: Job) => !job.isRoutine && (["queued", "working", "waiting"].includes(job.status) || (job.status === "done" && hasOpenStep(job)));
  const weight = ({ isYours, minutes }: Flying) => (isYours ? minutes ?? UNKNOWN_MINUTES : Infinity);
  return jobs.filter(isOpen)
    .map((job): Flying => ({ id: job.id, title: job.title, hungDays: hungFor(job, now), isYours: job.status === "waiting" || job.status === "done", minutes: minutesOf(job) }))
    .sort((a, b) => (weight(a) === weight(b) ? 0 : weight(a) - weight(b)));
}

/** Since Monday. */
export function thisWeek(kites: readonly Kite[], now = Date.now()): Kite[] {
  const today = new Date(startOfDay(now));
  const monday = today.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return kites.filter(({ cutAt }) => cutAt >= monday);
}

/** True only for the cut that takes the week to its goal. `shown` is every kite the user was told about, these ones included. */
export function reachedGoal(news: readonly Kite[], shown: readonly Kite[], goal: number, now = Date.now()): boolean {
  const count = thisWeek(shown, now).length;
  return goal > 0 && count >= goal && count - thisWeek(news, now).length < goal;
}

/** Tells about each cut once. */
export function watchCuts(onCut: (kites: Kite[]) => void, past: readonly Job[] = []) {
  let told: ReadonlySet<string> = new Set(past.filter(isCut).map(({ id }) => id));
  return (jobs: readonly Job[]) => {
    if (!jobs.some((job) => isCut(job) && !told.has(job.id))) return;
    const news = kitesOf(jobs).filter(({ id }) => !told.has(id));
    told = new Set([...told, ...news.map(({ id }) => id)]);
    onCut(news);
  };
}

const LENGTHS = [[365, "year", "साल", "saal"], [30, "month", "महीने", "mahine"], [7, "week", "हफ़्ते", "hafte"], [1, "day", "दिन", "din"]] as const;
/** 60 days as "2 months", in the words that are asked for. */
function howLong(days: number, words: 1 | 2 | 3): string {
  const unit = LENGTHS.find(([length]) => days >= length * (length > 1 && length < 365 ? 2 : 1)) ?? LENGTHS[3];
  const count = Math.round(days / unit[0]);
  return `${count} ${unit[words]}${words === 1 && count !== 1 ? "s" : ""}`;
}

/** Said out loud when the user cuts one. Written here and never by a model, so it can't invent praise. */
export function cutLine({ hungDays, isComeback }: Kite, reached: Goal | null, isHinglish = false): string {
  const kite = isHinglish
    ? isComeback ? "वापसी हो तो ऐसी, पहली पतंग कट गई।" : hungDays > 0 ? `${howLong(hungDays, 2)} से लटका था, कट गया।` : "कट गया।"
    : isComeback ? "Good to have you back." : hungDays > 0 ? `That one hung over you for ${howLong(hungDays, 1)}.` : "That one is off your mind.";
  const goal = reached && (isHinglish
    ? `इस हफ़्ते की ${reached.goal} पतंगें पूरी।${reached.treat ? ` अब इनाम का time: ${reached.treat}।` : ""}`
    : `That makes ${reached.goal} this week.${reached.treat ? ` Time for your treat: ${reached.treat}.` : ""}`);
  return ["Cut loose!", kite, goal].filter(Boolean).join(" ");
}
/** The same for the phone. */
export function writtenCut({ title, hungDays }: Pick<Kite, "title" | "hungDays">, isHinglish = false): string {
  const line = isHinglish
    ? hungDays > 0 ? `${howLong(hungDays, 3)} se latka tha, ab kat gaya.` : "Kat gaya."
    : hungDays > 0 ? `It hung over you for ${howLong(hungDays, 1)}. Now it’s gone.` : "That one is off your mind.";
  return `🪁 *Cut loose!* ${title}\n${line}`;
}
