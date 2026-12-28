import type { LeftKind } from "../../../agent/src/left-to";

export type StepKind = "search" | "web" | "press" | "type" | "command" | "file" | "skill" | "plugin" | "crew" | "you";
/** Someone the job sent out to look something up. `isSeen` is false if that page never came up in its reading. */
export type Helper = { id: string; name: string; goal: string; state: "working" | "done" | "partial" | "failed"; doing: string; facts: { text: string; source: string; isSeen: boolean }[]; missing: string; startedAt: number; endedAt: number | null };
export type Plan = { steps: { text: string; state: "todo" | "doing" | "done" }[]; doneWhen: string[] };
/** A second agent looking at the work. "open" means something was still not right after its last look. */
export type Check = { state: "checking" | "passed" | "open"; round: number; isReadBack: boolean; doing: string; points: { what: string; isMet: boolean; proof: string }[] };
export type Later = { id: string; title: string; details: string; isOnce: boolean; next: number | null; reminder: { person: string } | null; moment: Moment | null };
/** What something waits for when it has no time. */
export type Moment = { kind: "site"; name: string; site: string } | { kind: "back" };
/** A reminder that is due, and what is ready for it. */
export type Ring = { id: string; title: string; details: string; /** Set when it is the last step of a finished job. */ step: { lastDate: string } | null; person: string; at: number; mood: "asking" | "calling" | "writing" | "message" | "checking"; isListening: boolean; number: string | null; message: string; moment: Moment | null; moves: { text: string; minutes: number }[] };
/** How the user likes things, in their words, and what Kitefall worked out how to do. */
export type Learned = { ways: { id: string; text: string; words: string; at: number }[]; knowHow: { name: string; description: string; uses: number; firstSeconds: number; lastSeconds: number }[] };
export type Given = { added: number; later: string[]; passedOn: string[]; noted: string[]; facts: string[]; unseen: string[]; /** On the user's own list, as only they can do it. */ kept: string[]; /** The same, because nobody could tell what it means. */ unclear: string[]; isLift: boolean; /** What became of a running list, such as things to order. */ listed: string | null };
/** The user and Kitefall working side by side. Questions wait for the break. */
export type Tandem = { phase: "focus" | "break" | "over"; minutes: number; startedAt: number; endsAt: number; yours: { taskId: string; title: string } | null };
/** Work that was only ever the user's own. Kitefall just keeps it on the list. */
export const isLeftToUser = ({ status, startedAt }: Task) => status === "done" && startedAt === null;
/** Everything Kitefall moved while they worked together. */
export const workedOn = (tasks: readonly Task[], since: number) => tasks.filter((task) => !isLeftToUser(task) && (!isOver(task) || (task.endedAt ?? 0) >= since));
/** Getting started on something, one tiny move at a time. */
export type Lift = { goal: string; taskId: string | null; startedAt: number; endedAt: number | null; moves: { text: string; say: string; minutes: number }[]; at: number; mood: "thinking" | "going" | "speaking" | "listening" | "resting" | "over"; line: string; heard: string; restUntil: number | null };
export type Step = { kind: StepKind; text: string; detail?: string; at: number };
export type Change = { path: string; isNew: boolean; added: number; removed: number; lines: { mark: "same" | "added" | "removed" | "gap"; number: number | null; text: string }[] };
export type Checks = { passed: number; failed: number; tests: { name: string; isPassed: boolean }[] };
export type Bench = { change: Change | null; checks: Checks | null; output: string; pages: { count: number; at: number } | null; draft: string | null };
export type Settings = { isVoiceOn: boolean; checkInAt: string; weekGoal: number; treat: string; isRemembering: boolean; writing: string };
export type Detail = { label: string; value: string; /** Who it is about, if it is not the user. */ person?: string; /** What the user said, if Kitefall picked it up by itself. */ words?: string; at?: number };
export type Status = "queued" | "working" | "waiting" | "done" | "failed" | "stopped";
export type Question = { kind: "approve" | "question" | "takeover"; text: string; detail?: string };
/** A page Kitefall opened for the user, at its place in the order. */
export type Listed = { url: string; title: string; by: string; why: string; seconds: number | null; doneAt: number | null };
/** A list typed into a page, row by row. "yours" is the row the user did to show how. */
export type Row = { label: string; state: "todo" | "doing" | "in" | "left" | "yours"; why: string };
export type Rows = { id: string; name: string; site: string; yoursMs: number; rows: Row[] };
export type Task = {
  id: string; title: string; details: string; note: { id: string; text: string; from: "laptop" | "phone" | "whatsapp" }; tab: { site: string } | null; status: Status;
  steps: Step[]; stepCount?: number; bench: Bench | null; list: Listed[] | null; rows: Rows | null; plan: Plan | null; helpers: Helper[] | null; check: Check | null; after: string[]; wasCutOff: boolean; offer: { text: string } | null; learned: string | null; question: Question | null; result: { isDone: boolean; summary: string; details: string; files: string[]; yourStep: { text: string; minutes: number; lastDate: string | null; kind?: LeftKind } | null } | null;
  putOffDays: number; due: string | null; isRoutine: boolean; stepDoneAt: number | null;
  addedAt: number; startedAt: number | null; endedAt: number | null;
};
export type Health = { /** The chat the user can write from while they are out. */ phone: string | null; cpu: number; memoryGb: number; totalGb: number; cores: number; canRunCommands: boolean; isExtensionOld: boolean; system: "ubuntu" | "mac" };
export type Order = { id: string; tabId: number; site: string; name: string; args: unknown[] };

export const isOver = ({ status }: Task) => status === "done" || status === "failed" || status === "stopped";
/** Five pages of one site read in a row are one line, not five. */
export const linesOf = ({ steps }: Task) => steps.filter(({ text }, index) => text !== steps[index + 1]?.text);
/** Done, except for one small thing only the user can do. A job that failed is Kitefall's to try again, and never shown as theirs. */
export const hasOpenStep = ({ status, result, stepDoneAt }: Task) => status === "done" && Boolean(result?.yourStep) && stepDoneAt === null;
/** A job isn't called done while its last step is still open. */
export const shownStatus = (task: Task): Status | "yours" => (hasOpenStep(task) ? "yours" : task.status);
export const isActive = ({ status }: Task) => status === "working" || status === "waiting";
