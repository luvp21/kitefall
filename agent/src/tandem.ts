import { type Language, inWords } from "./language.ts";
import { type Task, isOver } from "./tasks.ts";

/** Focus: both work, and questions wait. Break: the user says yes or no. Over: what came off the pile. */
export type Tandem = { phase: "focus" | "break" | "over"; minutes: number; startedAt: number; endsAt: number; language: Language; yours: { taskId: string; title: string } | null };
type Options = { tasks: () => readonly Task[]; say: (line: string) => void; onChange: (tandem: Tandem | null) => void; onBreak: () => void; now?: () => number };

const MINUTE = 60_000;
const BREAK_MINUTES = 5;
/** Even when everything is done early, nobody is sent into a break in the first moments. */
const SETTLES_MS = 5000;

/** Work that was only ever the user's own. Kitefall just keeps it on the list. */
export const isLeftToUser = ({ startedAt, status }: Pick<Task, "startedAt" | "status">) => status === "done" && startedAt === null;
/** Everything that moved while they worked together, whenever it was handed over. */
export const workedOn = (tasks: readonly Task[], since: number) => tasks.filter((task) => !isLeftToUser(task) && (!isOver(task) || (task.endedAt ?? 0) >= since));

const inHindi = (count: number) => (count === 1 ? "एक काम" : `${count} काम`);
const inEnglish = (count: number) => (count === 1 ? "one job" : `${count} jobs`);
/** Counted here, never by a model. */
export function breakLine(tasks: readonly Task[], since: number, isYoursDone: boolean, language: Language): string {
  const worked = workedOn(tasks, since);
  const hasStep = ({ result, stepDoneAt }: Task) => Boolean(result?.yourStep) && stepDoneAt === null;
  const done = worked.filter((task) => task.status === "done" && !hasStep(task)).length;
  const nearly = worked.filter((task) => isOver(task) && hasStep(task)).length;
  const waiting = worked.filter(({ status }) => status === "waiting").length;
  return [
    isYoursDone ? inWords(language, "Your part is done.", "तुम्हारा काम हो गया।") : inWords(language, "Time for a break.", "चलो, अब break लो।"),
    done > 0 && inWords(language, `Meanwhile I finished ${inEnglish(done)}.`, `इतने में मैंने ${inHindi(done)} निपटा ${done === 1 ? "दिया" : "दिए"}।`),
    nearly > 0 && inWords(language, `There is one small step left for you in ${inEnglish(nearly)}.`, `${inHindi(nearly)} में तुम्हारा एक छोटा सा step बचा है।`),
    waiting > 0 && inWords(language, `${waiting === 1 ? "One job just needs" : `${waiting} jobs just need`} your yes.`, `${inHindi(waiting)} में बस तुम्हारी हाँ चाहिए।`),
  ].filter(Boolean).join(" ");
}

/** The user and Kitefall work side by side for a while. The boring jobs run on their own, and the yeses are kept for the break. */
export function createTandem({ tasks, say, onChange, onBreak, now = Date.now }: Options) {
  let tandem: Tandem | null = null;
  const show = (next: Tandem | null) => { tandem = next; onChange(tandem); };
  const isYoursDone = ({ yours }: Tandem) => Boolean(yours && tasks().find(({ id }) => id === yours.taskId)?.stepDoneAt);

  function takeBreak() {
    if (tandem?.phase !== "focus") return;
    const { startedAt, language } = tandem;
    show({ ...tandem, phase: "break", endsAt: now() + BREAK_MINUTES * MINUTE });
    say(breakLine(tasks(), startedAt, isYoursDone(tandem), language));
    onBreak();
  }

  return {
    get: () => tandem,
    /** Questions wait while the user is focused, so that nothing pulls them out of it. */
    isHolding: () => tandem?.phase === "focus",
    start: (minutes: number, yours: Tandem["yours"], language: Language = "English") => show({ language, phase: "focus", minutes, startedAt: now(), endsAt: now() + minutes * MINUTE, yours }),
    /** The user's own job was handed to Kitefall halfway. */
    giveAway: () => { if (tandem) show({ ...tandem, yours: null }); },
    takeBreak,
    stop: () => show(null),
    /** Called every second. */
    look() {
      if (!tandem || tandem.phase === "over") return;
      const worked = workedOn(tasks(), tandem.startedAt);
      const isAllSettled = worked.every((task) => isOver(task) || task.status === "waiting");
      const isFree = !tandem.yours || isYoursDone(tandem);
      if (tandem.phase === "focus") {
        if (now() >= tandem.endsAt || (isAllSettled && isFree && now() - tandem.startedAt > SETTLES_MS)) takeBreak();
        return;
      }
      if (now() >= tandem.endsAt || (isFree && worked.every(isOver))) show({ ...tandem, phase: "over", endsAt: now() });
    },
  };
}
