import { isReady, readyWords, stepLine } from "../left-to.ts";
import { needsUser, openSteps } from "../checkin.ts";
import type { Button, Page } from "../line.ts";
import { type Task, isOver } from "../tasks.ts";
import type { Question } from "../worker.ts";
import { longWords } from "../youtube.ts";
import { countOf, cutTo, howLong, questionTag, when } from "./words.ts";

const PER_PAGE = 6;
const LAST_STEPS = 4;
const MOST_DETAILS = 1600;
const MOST_QUESTION = 1500;
const MOST_STEPS = 40;
const MOST_LISTED = 10;
const BUTTON_LENGTH = 40;
const MENU: Button = { label: "‹ Menu", say: "menu" };

const SIGNS: Record<Task["status"], string> = { queued: "🕓", working: "⏳", waiting: "✋", done: "✅", failed: "⚠️", stopped: "⏹" };
const WORDS: Record<Task["status"], string> = { queued: "Waiting its turn", working: "Being worked on", waiting: "Needs you", done: "Done", failed: "Not finished", stopped: "Stopped" };
export const signOf = (task: Task) => (isReady(task) ? "👉" : SIGNS[task.status]);
const wordsOf = (task: Task) => (isReady(task) ? readyWords(task).long : WORDS[task.status]);
export const openButton = (task: Task): Button => ({ label: `${signOf(task)} ${cutTo(task.title, BUTTON_LENGTH)}`, say: `job:${task.id}` });

/** What a job is doing this moment, in one line. */
export function doing({ status, steps, question, result }: Task): string {
  if (question) return cutTo(question.text, 120);
  if (status === "working") return cutTo(steps.at(-1)?.text ?? "Getting started", 120);
  return status === "queued" ? "Waiting its turn" : cutTo(result?.summary ?? WORDS[status], 160);
}

/** One message about the jobs from one order, which follows them until they are over. */
export function orderPage(tasks: readonly Task[]): Page {
  const left = tasks.filter((task) => !isOver(task)).length;
  const ready = tasks.filter(isReady).length;
  const title = left > 0 ? `On it: ${countOf(left, "job")} going` : ready > 0 ? (tasks.length === 1 ? readyWords(tasks[0]).long : `My part is over. ${ready} still ${ready === 1 ? "needs" : "need"} you`) : "All finished";
  return { text: `*${title}*\n\n${tasks.map((task) => `${signOf(task)} *${task.title}*\n${doing(task)}`).join("\n\n")}`, rows: tasks.slice(0, PER_PAGE).map((task) => [openButton(task)]) };
}

/** What was put on the user's own list, each with a button to tick it off. */
export const keptPage = (list: readonly { id: string; title: string }[], text: string): Page =>
  ({ text, rows: list.slice(0, PER_PAGE).map(({ id, title }) => [{ label: `✓ ${cutTo(title, BUTTON_LENGTH)}`, say: `ticked:${id}` }]) });

/** Every job, the newest first. */
export function jobsPage(all: readonly Task[], from: number): Page {
  const going = all.filter((task) => !isOver(task));
  const past = all.filter(isOver).toReversed();
  const list = [...going, ...past];
  if (list.length === 0) return { text: "*Your jobs*\nNothing here yet. Send me something you have been putting off.", rows: [[MENU]] };
  const start = Math.max(0, Math.min(from, list.length - 1));
  const shown = list.slice(start, start + PER_PAGE);
  const turns = [...(start > 0 ? [{ label: "‹ Newer", say: `jobs:${Math.max(0, start - PER_PAGE)}` }] : []), ...(start + PER_PAGE < list.length ? [{ label: "Older ›", say: `jobs:${start + PER_PAGE}` }] : [])];
  const lines = shown.map((task) => `${signOf(task)} *${task.title}*\n${isOver(task) ? `${wordsOf(task)}, ${when(task.endedAt ?? task.addedAt)}` : doing(task)}`);
  return {
    text: `*Your jobs*\n${going.length > 0 ? `${going.length} going, ` : ""}${past.length} finished\n\n${lines.join("\n\n")}`,
    rows: [...shown.map((task) => [openButton(task)]), ...(turns.length > 0 ? [turns] : []), [...(going.length > 1 ? [{ label: "Stop them all", say: "stopall" }] : []), MENU]],
  };
}

/** Everything that goes nowhere without the user. */
export function leftPage(all: readonly Task[]): Page {
  const waiting = needsUser(all);
  if (waiting.length === 0) return { text: "*Nothing needs you*\nWhatever is left, the laptop is doing.", rows: [[MENU]] };
  const lines = waiting.map(({ title, question, result, due }) => `${question ? "✋" : "👉"} *${title}*${due ? ` (last date ${due})` : ""}\n${question ? cutTo(question.text, 200) : stepLine(result?.yourStep, 300)}`);
  const rows = waiting.slice(0, PER_PAGE).map((task) => (task.question ? [openButton(task)] : [openButton(task), { label: "✓ Done", say: `ticked:${task.id}` }]));
  return { text: `*Only these need you*\n\n${lines.join("\n\n")}`, rows: [...rows, [MENU]] };
}

function questionRow(id: string, question: Question): Button[] {
  const tag = questionTag(question);
  if (question.kind === "question") return [{ label: "Write the answer", say: `write:${id}:${tag}` }];
  const [yes, no] = question.kind === "approve" ? ["Yes, go ahead", "No"] : ["I’ve done it", "Skip it"];
  return [{ label: yes, say: `yes:${id}:${tag}` }, { label: no, say: `no:${id}:${tag}` }];
}

function buttonsOf(task: Task, hasPicture: boolean): Button[][] {
  const { id, status, question, result, list, offer } = task;
  const step = task.result?.yourStep && task.stepDoneAt === null ? [{ label: "✓ I did my part", say: `tick:${id}` }, { label: "Get me started", say: `lift:${id}` }] : task.stepDoneAt !== null ? [{ label: "Not done after all", say: `untick:${id}` }] : [];
  const going = isOver(task) ? [] : [...(hasPicture ? [{ label: "👀 Watch live", say: `look:${id}` }] : []), { label: "Tell it something", say: `tell:${id}` }, { label: "Stop", say: `stop:${id}` }];
  const things = [
    ...(result?.files.length ? [{ label: `📎 Send ${countOf(result.files.length, "file")}`, say: `files:${id}` }] : []),
    ...(list?.length ? [{ label: "The links", say: `links:${id}` }] : []),
    ...(isOver(task) && hasPicture ? [{ label: "Last picture", say: `look:${id}` }] : []),
    ...(task.steps.length > 0 ? [{ label: "Every step", say: `steps:${id}` }] : []),
  ];
  const over = isOver(task) ? [...(task.wasCutOff && !task.tab ? [{ label: "Carry on", say: `go:${id}` }] : []), ...(task.tab ? [] : [{ label: "Do it again", say: `again:${id}` }]), { label: "Delete", say: `sure:${id}` }] : [];
  return [
    question ? questionRow(id, question) : [], step,
    offer ? [{ label: "Always do it so", say: `keep:${id}` }, { label: "Just this once", say: `drop:${id}` }] : [],
    going, things.slice(0, 2), things.slice(2), over, [{ label: status === "waiting" ? "‹ What needs me" : "‹ All jobs", say: status === "waiting" ? "left" : "jobs" }],
  ].filter((row) => row.length > 0);
}

const PLAN_SIGNS = { done: "✓", doing: "▸", todo: "○" };
/** One job with everything there is to know, and everything that can be done about it. */
export function jobPage(task: Task, hasPicture: boolean): Page {
  const { title, note, result, question, plan, check, rows, steps, startedAt, endedAt, putOffDays, due, offer } = task;
  const took = startedAt && endedAt ? `, took ${howLong(endedAt - startedAt)}` : "";
  const met = check?.points.filter(({ isMet }) => isMet).length ?? 0;
  const text = [
    `${signOf(task)} *${title}*\n${wordsOf(task)}, from ${when(task.addedAt)}${took}${putOffDays > 0 ? `\nPut off for ${countOf(putOffDays, "day")}` : ""}${due ? `\nLast date ${due}` : ""}`,
    question && `✋ ${cutTo(question.kind === "approve" ? `${question.text}?` : question.text, MOST_QUESTION)}${question.detail ? `\n\n${cutTo(question.detail, MOST_QUESTION)}` : ""}`,
    result?.summary,
    result?.details && cutTo(result.details, MOST_DETAILS),
    result?.yourStep && `👉 *${result.yourStep.minutes > 0 ? `Your ${result.yourStep.minutes} min` : "Yours"}:* ${result.yourStep.text}${task.stepDoneAt === null ? "" : " ✓"}`,
    offer && `You said “${offer.text}”. Should I always do it so?`,
    rows && `${rows.rows.filter(({ state }) => state === "in" || state === "yours").length} of ${countOf(rows.rows.length, "row")} typed in`,
    !isOver(task) && plan && `*The plan*\n${plan.steps.map((step) => `${PLAN_SIGNS[step.state]} ${step.text}`).join("\n")}`,
    !isOver(task) && steps.length > 0 && `*Right now*\n${steps.slice(-LAST_STEPS).map((step) => `• ${cutTo(step.text, 120)}`).join("\n")}`,
    check && check.points.length > 0 && isOver(task) && `${check.isReadBack ? "Read back from the page" : "Checked by a second agent"}: ${met} of ${check.points.length} right`,
  ].filter(Boolean).join("\n\n");
  return { text: note.text && note.text !== title ? `${text}\n\nYou said: “${cutTo(note.text, 300)}”` : text, rows: buttonsOf(task, hasPicture) };
}

export function stepsPage({ id, title, steps }: Task): Page {
  const shown = steps.slice(-MOST_STEPS);
  const skipped = steps.length - shown.length;
  return { text: `*${title}*\n${countOf(steps.length, "step")}${skipped > 0 ? `, the last ${shown.length} are here` : ""}\n\n${shown.map((step) => `• ${cutTo(step.text, 90)}`).join("\n")}`, rows: [[{ label: "‹ Back to the job", say: `job:${id}` }]] };
}

/** The pages it found, in the order to look at them. */
export function linksPage({ id, title, list }: Task): Page {
  const shown = (list ?? []).slice(0, MOST_LISTED);
  const lines = shown.map((page, index) => `${page.doneAt === null ? `${index + 1}.` : "✓"} *${cutTo(page.title, 100)}*${page.seconds ? ` (${longWords(page.seconds)})` : ""}\n${page.url}`);
  const ticks = shown.map((page, index): Button => ({ label: page.doneAt === null ? `${index + 1}` : `✓ ${index + 1}`, say: `seen:${id}:${index}` }));
  const rows = Array.from({ length: Math.ceil(ticks.length / 5) }, (_, row) => ticks.slice(row * 5, row * 5 + 5));
  return { text: `*${title}*\nIn this order. Tap a number once you have seen it.\n\n${lines.join("\n\n")}`, rows: [...rows, [{ label: "Open them on the laptop", say: `tabs:${id}` }], [{ label: "‹ Back to the job", say: `job:${id}` }]] };
}

export const surePage = ({ id, title }: Task): Page => ({ text: `Delete *${title}* from your history?\nIts files stay in your work folder. This can’t be undone.`, rows: [[{ label: "Delete it", say: `erase:${id}` }, { label: "Keep it", say: `job:${id}` }]] });

/** What is easiest to start on, for someone who can't get going. */
export function stuckPage(all: readonly Task[]): Page {
  const open = openSteps(all).slice(0, PER_PAGE);
  return {
    text: `*Get me started*\n${open.length > 0 ? "Pick one, or write what you can’t get going on. " : "Write what you can’t get going on. "}I’ll cut it into tiny moves and go through them with you.`,
    rows: [...open.map(({ id, title }) => [{ label: cutTo(title, BUTTON_LENGTH), say: `lift:${id}` }]), [{ label: "Something else", say: "goal" }, MENU]],
  };
}
