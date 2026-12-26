import type { Detail } from "../details.ts";
import type { KnowHow } from "../know-how.ts";
import type { Lift } from "../lift.ts";
import type { Button, Page } from "../line.ts";
import type { Health } from "../machine.ts";
import type { Upcoming } from "../routines.ts";
import type { Settings } from "../settings.ts";
import { flying, kitesOf, thisWeek } from "../sky.ts";
import { type Tandem, workedOn } from "../tandem.ts";
import { type Task, isOver } from "../tasks.ts";
import type { Way } from "../ways.ts";
import { LET_GO, QUESTION } from "../pitch.ts";
import { clockWords, comingUp, countOf, cutTo, howLong, tagOf, when } from "./words.ts";

const MOST_LINES = 8;
const BUTTON_LENGTH = 34;
export const LENGTHS = [10, 25, 50];
export const CHECK_IN_TIMES = ["09:00", "19:00", "21:00"];
/** What usually stands between someone and starting. */
export const REASONS = [
  ["Too big", "It feels too big"], ["Don’t know how", "I don't know how to do this move, or what to say or write"], ["Don’t feel like it", "I just don't feel like it"],
  ["Do it for me", "I can't do this, please do it for me"], ["Not now", "I can't do it right now, I need a break"],
] as const;
const MENU: Button = { label: "‹ Menu", say: "menu" };
const pairs = (list: readonly Button[]): Button[][] => Array.from({ length: Math.ceil(list.length / 2) }, (_, row) => list.slice(row * 2, row * 2 + 2));

export function menuPage(tasks: readonly Task[], waiting: number, planned: number): Page {
  const going = tasks.filter((task) => !isOver(task)).length;
  return {
    text: `*Kitefall*\n${going > 0 ? `${countOf(going, "job")} going on your laptop.` : QUESTION} Send it to me like a note to yourself, as text, a voice note, a photo or a file.`,
    rows: pairs([
      { label: `Jobs${going > 0 ? ` (${going})` : ""}`, say: "jobs" }, { label: `Needs me${waiting > 0 ? ` (${waiting})` : ""}`, say: "left" },
      { label: `Later${planned > 0 ? ` (${planned})` : ""}`, say: "later" }, { label: "Work together", say: "together" },
      { label: "Get me started", say: "stuck" }, { label: "Let go", say: "sky" }, { label: "About me", say: "you" }, { label: "Settings", say: "settings" },
    ]),
  };
}

export const helpPage = (): Page => ({
  text: `*What you can send*
• Any job, written or as a voice note. Several in one message is fine.
• Photos, PDFs, Office files and text, with or without words. Up to 20 MB each.
• “Make it shorter”, to change a job that is going on or was just done.
• “Call Mumma at 8 pm” or “every Monday at 9, …”, for later.
• “From now on, keep letters to one page”, and I’ll remember it.

*Menu*
/jobs every job, and what can be done about it
/left what needs you
/later what is planned
/together work side by side, such as /together 25 my report
/stuck get started on something, such as /stuck my essay
/sky what you stopped putting off
/you your details, and what I learned
/settings voice, daily reminder and weekly goal
/stop stop the jobs you sent from here

What you have to do in the browser yourself, such as signing in or typing a password, still happens on the laptop.`,
  rows: [[MENU]],
});

const waitsFor = ({ moment, isOnce, next }: Upcoming) => {
  if (moment) return `${isOnce ? "When" : "Every time"} you ${moment.kind === "site" ? `open ${moment.name}` : isOnce ? "are back" : "come back"}`;
  return `${next ? comingUp(next) : "Soon"}${isOnce ? "" : ", repeats"}`;
};
export function laterPage(list: readonly Upcoming[]): Page {
  if (list.length === 0) return { text: "*Nothing planned*\nWrite something like “remind me to call Mumma at 8 pm” or “every Monday at 9, sum up my week”.", rows: [[MENU]] };
  const shown = [...list].sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity)).slice(0, MOST_LINES);
  const more = list.length - shown.length;
  return { text: `*Later*\n\n${shown.map((item) => `${item.reminder ? "🔔" : "🕓"} *${item.title}*\n${waitsFor(item)}`).join("\n\n")}${more > 0 ? `\n\nAnd ${more} more after these.` : ""}`, rows: [...shown.map((item) => [{ label: `✕ ${cutTo(item.title, BUTTON_LENGTH)}`, say: `unlater:${item.id}` }]), [MENU]] };
}

const MINUTE = 60_000;
/** Both sides of the work, and the time that is left. */
export function togetherPage(tandem: Tandem | null, tasks: readonly Task[], now = Date.now()): Page {
  if (!tandem) return { text: "*Work together*\nWrite everything on your plate. I take the boring jobs, you get one to start on, and my questions wait for the break. How long?", rows: [LENGTHS.map((length) => ({ label: `${length} min`, say: `pick:${length}` })), [MENU]] };
  const { phase, minutes, startedAt, endsAt, yours } = tandem;
  const worked = workedOn(tasks, startedAt);
  const done = worked.filter(({ status, result, stepDoneAt }) => status === "done" && !(result?.yourStep && stepDoneAt === null)).length;
  const waiting = worked.filter(({ status }) => status === "waiting").length;
  const own = tasks.find(({ id }) => id === yours?.taskId);
  const mine = yours ? `*You:* ${yours.title}${own?.stepDoneAt ? " ✓" : ""}` : "*You:* nothing but the yeses";
  const ours = `*Kitefall:* ${done} of ${countOf(worked.length, "job")} done${waiting > 0 ? `, ${waiting} waiting for your yes` : ""}`;
  const left = howLong(Math.max(0, endsAt - now));
  const own2 = own && !own.stepDoneAt ? [[{ label: "✓ I did my part", say: `tick:${own.id}` }]] : [];
  if (phase === "focus") return { text: `*Working together*\n${left} left of ${minutes}\n\n${mine}\n${ours}`, rows: [...own2, [{ label: "Take the break now", say: "break" }, { label: "Stop", say: "apart" }]] };
  if (phase === "break") return { text: `*Break*\n${left} left\n\n${mine}\n${ours}`, rows: [...own2, [{ label: "What needs me", say: "left" }, { label: "End the break", say: "apart" }]] };
  return { text: `*That round is over*\n\n${mine}\n${ours}`, rows: [[{ label: `Another ${minutes} min`, say: "round" }, { label: "Enough for now", say: "apart" }]] };
}

/** One tiny move at a time. */
export function liftPage(lift: Lift | null): Page {
  if (!lift) return { text: "Nothing is being started right now.", rows: [[{ label: "Get me started", say: "stuck" }, MENU]] };
  const { goal, moves, at, mood, line, heard, startedAt, endedAt } = lift;
  const move = moves[at];
  const stop: Button = { label: "Stop for now", say: "unlift" };
  if (mood === "over") return { text: `🪁 *Off it goes*\n${countOf(moves.length, "move")}, done in ${howLong((endedAt ?? startedAt) - startedAt)}.`, rows: [[MENU]] };
  if (!move) return { text: `*${goal.split("\n")[0]}*\nMaking it small…`, rows: [[stop]] };
  if (mood === "thinking") return { text: `“${heard}”\nMaking it easier…`, rows: [[stop]] };
  const news = line && line !== move.say && !line.endsWith(move.say) ? `\n\n${line}` : "";
  if (mood === "resting") return { text: `*Resting*\nI’ll write when it is time to go on.${news}`, rows: [[{ label: "I’m back", say: "did:back" }, stop]] };
  return { text: `Move ${at + 1} of ${moves.length}, about ${move.minutes} min\n\n*${move.text}*${news}`, rows: [[{ label: "Did it", say: `did:${at}` }, { label: "I’m stuck", say: "why" }], [stop]] };
}
export const whyPage = (): Page => ({ text: "*What’s in the way?*\nTap one, or write it in your own words.", rows: [...pairs(REASONS.map(([label], index) => ({ label, say: `because:${index}` }))), [{ label: "Write it", say: "trouble" }, { label: "‹ Back", say: "lift" }]] });

export function skyPage(tasks: readonly Task[], { weekGoal, treat }: Settings): Page {
  const kites = kitesOf(tasks);
  const week = thisWeek(kites);
  const open = flying(tasks);
  const goal = weekGoal > 0 ? `\n${Math.min(week.length, weekGoal)} of ${weekGoal} for this week’s goal${treat ? `, then: ${treat}` : ""}` : "";
  const cut = kites.slice(0, MOST_LINES).map(({ title, cutAt, isYours }) => `🪁 ${title}\n${isYours ? "You" : "Kitefall"}, ${when(cutAt)}`);
  const still = open.slice(0, MOST_LINES).map(({ title, isYours, minutes }) => `• ${title}${isYours && minutes ? ` (${minutes} min of yours)` : ""}`);
  return {
    text: [kites.length > 0 ? `*${countOf(kites.length, "thing")} you ${LET_GO}*\n${week.length} this week${goal}` : `*Nothing let go yet*${goal}`, cut.length > 0 && cut.join("\n\n"), still.length > 0 && `*Still up there*\n${still.join("\n")}`].filter(Boolean).join("\n\n"),
    rows: [[{ label: "Set a weekly goal", say: "settings" }, MENU]],
  };
}

/** Telegram takes no more than a hundred buttons, and nobody reads that many. */
const MOST_DETAILS = 24;
export function youPage(details: readonly Detail[], hasWriting: boolean): Page {
  const shown = details.slice(-MOST_DETAILS);
  const more = details.length > shown.length ? ` These are the last ${shown.length} of ${details.length}, the rest is on the board.` : "";
  const list = details.length > 0 ? `Tap one to see it. I use these in every job, so I don’t have to ask you.${more}` : "Nothing saved yet. Tell me about yourself once, and I never have to ask again.";
  return {
    text: `*About me*\n${list}`,
    rows: [
      ...pairs(shown.map(({ label }) => ({ label: cutTo(label, BUTTON_LENGTH), say: `detail:${tagOf(label)}` }))), [{ label: "Tell me about you", say: "about" }, { label: "+ Add one", say: "add" }],
      [hasWriting ? { label: "Forget how I write", say: "unwriting" } : { label: "Write like me", say: "writing" }, { label: "What I learned", say: "learned" }], [MENU],
    ],
  };
}
export const detailPage = ({ label, value }: Detail): Page => ({ text: `*${label}*\n${value}`, rows: [[{ label: "Change it", say: `edit:${tagOf(label)}` }, { label: "Remove it", say: `undetail:${tagOf(label)}` }], [{ label: "‹ About me", say: "you" }]] });

export function learnedPage(ways: readonly Way[], knowHow: readonly KnowHow[]): Page {
  if (ways.length + knowHow.length === 0) return { text: "*What I learned*\nNothing yet. Say something like “from now on, keep letters to one page”.", rows: [[{ label: "‹ About me", say: "you" }]] };
  const [shownWays, shownJobs] = [ways.slice(-MOST_LINES), knowHow.slice(0, MOST_LINES)];
  return {
    text: ["*What I learned*", shownWays.length > 0 && `*How you like things*\n${shownWays.map(({ text }, index) => `${index + 1}. ${text}`).join("\n")}`, shownJobs.length > 0 && `*Jobs I know how to do*\n${shownJobs.map(({ name, description }) => `• ${name.replaceAll("-", " ")}: ${cutTo(description, 100)}`).join("\n")}`].filter(Boolean).join("\n\n"),
    rows: [...pairs(shownWays.map(({ id }, index) => ({ label: `✕ Forget ${index + 1}`, say: `unway:${id}` }))), ...pairs(shownJobs.map(({ name }) => ({ label: `✕ ${cutTo(name.replaceAll("-", " "), BUTTON_LENGTH)}`, say: `unknow:${tagOf(name)}` }))), [{ label: "‹ About me", say: "you" }]],
  };
}

export function settingsPage({ isVoiceOn, checkInAt, weekGoal, treat }: Settings, { cpu, memoryGb, totalGb }: Health): Page {
  const tick = (time: string) => `${checkInAt === time ? "✓ " : ""}${time ? clockWords(time) : "Never"}`;
  return {
    text: `*Settings*\n\n*Voice on the laptop:* ${isVoiceOn ? "on" : "off"}\n*Daily reminder of what is left:* ${checkInAt ? clockWords(checkInAt) : "never"}\n*Weekly goal:* ${weekGoal > 0 ? countOf(weekGoal, "thing") : "none"}${treat ? `\n*Your treat:* ${treat}` : ""}\n\nLaptop: ${Math.round(cpu / 5) * 5}% CPU, ${Math.round(memoryGb)} of ${Math.round(totalGb)} GB memory`,
    rows: [
      [{ label: isVoiceOn ? "Turn the voice off" : "Turn the voice on", say: "voice" }],
      [...CHECK_IN_TIMES, ""].map((time) => ({ label: tick(time), say: `at:${time.replace(":", "") || "never"}` })), [{ label: "Another time", say: "time" }],
      [...(weekGoal > 0 ? [{ label: "Goal −", say: "goals:less" }] : []), { label: "Goal +", say: "goals:more" }, { label: "My treat", say: "treat" }], [MENU],
    ],
  };
}
