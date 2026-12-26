import { needsUser } from "../checkin.ts";
import { canKeep } from "../details.ts";
import type { Board, Page } from "../line.ts";
import { writtenCut } from "../sky.ts";
import { type Task, isOver } from "../tasks.ts";
import { createFollower } from "./follow.ts";
import { jobPage, jobsPage, keptPage, leftPage, linksPage, stepsPage, stuckPage, surePage } from "./job-pages.ts";
import type { Office } from "./office.ts";
import { CHECK_IN_TIMES, REASONS, detailPage, helpPage, laterPage, learnedPage, liftPage, menuPage, settingsPage, skyPage, togetherPage, whyPage, youPage } from "./other-pages.ts";
import { questionTag, readTime, tagOf } from "./words.ts";

/** After this long, a message is a new job again and no answer to a page. */
const WAITS_MS = 5 * 60_000;
const USUAL_MINUTES = 25;
const LONGEST_MINUTES = 90;
const MOST_GOAL = 50;
/** Pages that change by themselves while they are open. */
const LIVE = new Set(["job", "jobs", "left", "together", "lift"]);
type Wanted = "tell" | "answer" | "together" | "goal" | "trouble" | "detail" | "about" | "writing" | "value" | "time" | "treat" | "number";
type Waiting = { what: Wanted; id: string; more: string; at: number };
const PROMPTS: Record<Wanted, string> = {
  tell: "What should change? It hears you before its next move.", answer: "Write your answer, or say it in a voice note.",
  together: "Write or say everything on your plate, in one message.", goal: "What can’t you get going on?", trouble: "What’s in the way?",
  detail: "Write it as *name: value*, such as *College: Riverside College*.", value: "Write the new value.",
  about: "Tell me about yourself, in any language, as text or a voice note: who you are, who your people are, what you use. I keep it, so I never have to ask twice.",
  writing: "Send me something you wrote yourself, such as an email or a long message. What I write for you will sound like that.",
  time: "At what time? Such as *8:30 pm*.", treat: "What will you treat yourself to once the week’s goal is reached?", number: "Send me the number and I’ll keep it.",
};
type Options = {
  board: Board; office: () => Office; say: (text: string) => Promise<void>; shot: (id: string) => Promise<Buffer | null>;
  sendFiles: (task: Task) => Promise<void>; isHinglish: () => boolean; now?: () => number;
};

/** All of Kitefall as pages in a chat: what the board on the laptop shows, with buttons for everything that can be done there. */
export function createApp({ board, office, say, shot, sendFiles, isHinglish, now = Date.now }: Options) {
  const tasks = () => office().tasks.list();
  const find = (id: string) => tasks().find((task) => task.id === id);
  const follower = createFollower({ board, tasks, shot, now });
  let waiting: Waiting | null = null;
  /** Jobs from the laptop that were looked at here, so their results come here as well. */
  let followed: ReadonlySet<string> = new Set();

  async function render(route: string): Promise<Page | null> {
    const [name, id = ""] = route.split(":");
    const task = find(id);
    if (["steps", "links", "sure", "job"].includes(name) && !task) return { text: "That job is not here any more.", rows: [[{ label: "‹ All jobs", say: "jobs" }]] };
    switch (name) {
      case "menu": return menuPage(tasks(), needsUser(tasks()).length, office().later.list().length);
      case "help": return helpPage();
      case "jobs": return jobsPage(tasks(), Number(id) || 0);
      case "job": return jobPage(task!, Boolean(await shot(id)));
      case "steps": return stepsPage(task!);
      case "links": return linksPage(task!);
      case "sure": return surePage(task!);
      case "left": return leftPage(tasks());
      case "later": return laterPage(office().later.list());
      case "together": return togetherPage(office().tandem.get(), tasks(), now());
      case "stuck": return office().lift.get() ? liftPage(office().lift.get()) : stuckPage(tasks());
      case "lift": return liftPage(office().lift.get());
      case "why": return whyPage();
      case "sky": return skyPage(tasks(), office().settings.get());
      case "you": return youPage(office().mine.list(), office().settings.get().writing !== "");
      case "detail": { const item = detailBy(id); return item ? detailPage(item) : youPage(office().mine.list(), office().settings.get().writing !== ""); }
      case "learned": { const { ways, knowHow } = await office().learned.list(); return learnedPage(ways, knowHow); }
      case "settings": return settingsPage(office().settings.get(), await office().machine());
      default: return null;
    }
  }
  const detailBy = (tag: string) => office().mine.list().find(({ label }) => tagOf(label) === tag);

  /** Shows a page in the message that was pressed, or in a new one. */
  async function show(route: string, message?: number): Promise<boolean> {
    const page = await render(route);
    if (!page) return false;
    const [name, id] = route.split(":");
    const task = name === "job" ? find(id) : undefined;
    if (task && !isOver(task)) followed = new Set([...followed, id]);
    // A message about an order keeps following it, so its buttons open pages of their own.
    const isOwn = message !== undefined && !follower.isOrder(message);
    if (isOwn) { follower.leave(message); await board.change(message, page); }
    const at = isOwn ? message : await board.post(page);
    if (at && LIVE.has(name)) follower.open(at, page, () => render(route));
    return true;
  }

  async function ask(what: Wanted, { id = "", more = "", intro = "" } = {}) {
    waiting = { what, id, more, at: now() };
    await board.post({ text: `${intro}${PROMPTS[what]}`, rows: [[{ label: "Never mind", say: "nevermind" }]] });
  }

  async function answerJob(id: string, tag: string, answer: string): Promise<string> {
    const question = find(id)?.question;
    if (question && questionTag(question) === tag) office().tasks.answer(id, answer);
    else await say("That question is closed, so nothing was answered.");
    return `job:${id}`;
  }
  async function tick(id: string, isDone: boolean) {
    const task = find(id);
    if (office().tasks.tickStep(id, isDone) && isDone && task) await say(writtenCut({ title: task.title, hungDays: task.putOffDays }, isHinglish()));
  }

  /** New jobs that were started from a page, so they get a message of their own. */
  async function startAgain(id: string) {
    const known = new Set(tasks().map((task) => task.id));
    if (!office().tasks.again(id, "phone")) { await say("That one can’t be done again from here."); return null; }
    await follower.order(tasks().filter((task) => !known.has(task.id)).map((task) => task.id));
    return null;
  }

  /** What a button does. It returns the page to show next, or null if the one that is there can stay. */
  const actions: Record<string, (id: string, more: string) => Promise<string | null>> = {
    stop: async (id) => { office().tasks.stop(id); return `job:${id}`; },
    stopall: async () => { for (const task of tasks().filter((item) => !isOver(item))) office().tasks.stop(task.id); return "jobs"; },
    yes: (id, tag) => answerJob(id, tag, "yes"), no: (id, tag) => answerJob(id, tag, "no"),
    write: async (id, tag) => { await ask("answer", { id, more: tag }); return null; },
    tell: async (id) => { await ask("tell", { id }); return null; },
    again: startAgain,
    go: async (id) => { if (!office().tasks.carryOn(id)) await say("There is nothing to carry on with."); return `job:${id}`; },
    tick: async (id) => { await tick(id, true); return `job:${id}`; }, untick: async (id) => { await tick(id, false); return `job:${id}`; },
    ticked: async (id) => { await tick(id, true); return "left"; },
    seen: async (id, index) => { office().tasks.tickListed(id, Number(index), !find(id)?.list?.[Number(index)]?.doneAt); return `links:${id}`; },
    tabs: async (id) => { const task = find(id); await say(task && await office().openList(task) ? "They are open on your laptop now." : "They could not be opened."); return null; },
    files: async (id) => { const task = find(id); if (task) await sendFiles(task); return null; },
    look: async (id) => { if (!await follower.watch(id)) await say("There is no window to look at right now."); return null; },
    unlook: async () => { await follower.unwatch(); return null; },
    keep: async (id) => { await office().learned.settle(id, true); return `job:${id}`; }, drop: async (id) => { await office().learned.settle(id, false); return `job:${id}`; },
    erase: async (id) => { office().tasks.forget([id]); return "jobs"; },
    unlater: async (id) => { office().later.remove(id); return "later"; },
    pick: async (minutes) => { await ask("together", { id: minutes }); return null; },
    break: async () => { office().tandem.break(); return "together"; }, round: async () => { office().tandem.again(); return "together"; }, apart: async () => { office().tandem.stop(); return "together"; },
    lift: async (id) => { office().lift.start(id); return "lift"; }, goal: async () => { await ask("goal"); return null; }, trouble: async () => { await ask("trouble"); return null; },
    // Pressing twice must not skip a move.
    did: async (at) => { if (at === "back") office().lift.answer("I'm back, let's go on"); else if (office().lift.get()?.at === Number(at)) office().lift.done(); return "lift"; },
    because: async (index) => { const reason = REASONS[Number(index)]; if (reason) office().lift.answer(reason[1]); return "lift"; },
    unlift: async () => { office().lift.stop(); return "stuck"; },
    add: async () => { await ask("detail"); return null; }, about: async () => { await ask("about"); return null; }, writing: async () => { await ask("writing"); return null; },
    unwriting: async () => { await office().settings.set({ writing: "" }); return "you"; }, edit: async (tag) => { await ask("value", { id: tag }); return null; },
    undetail: async (tag) => { await office().mine.set(office().mine.all().filter(({ label }) => tagOf(label) !== tag)); return "you"; },
    unway: async (id) => { await office().learned.forgetWay(id); return "learned"; },
    unknow: async (tag) => { const known = (await office().learned.list()).knowHow.find(({ name }) => tagOf(name) === tag); if (known) await office().learned.forgetKnowHow(known.name); return "learned"; },
    voice: async () => { await office().settings.set({ isVoiceOn: !office().settings.get().isVoiceOn }); return "settings"; },
    at: async (time) => { await office().settings.set({ checkInAt: CHECK_IN_TIMES.find((item) => item.replace(":", "") === time) ?? "" }); return "settings"; },
    goals: async (way) => { const goal = office().settings.get().weekGoal + (way === "more" ? 1 : -1); await office().settings.set({ weekGoal: Math.min(MOST_GOAL, Math.max(0, goal)) }); return "settings"; },
    time: async () => { await ask("time"); return null; }, treat: async () => { await ask("treat"); return null; },
    nevermind: async () => { waiting = null; return "menu"; },
  };

  async function saveDetail(text: string): Promise<string | null> {
    const [, label = "", value = ""] = /^([^:]{1,60}):\s*([\s\S]{1,500})$/.exec(text.trim()) ?? [];
    if (!label.trim() || !value.trim()) { await ask("detail"); return null; }
    return keepDetail(label.trim(), value.trim());
  }
  async function keepDetail(label: string, value: string): Promise<string | null> {
    if (!canKeep({ label })) { await say(`“${label}” isn’t saved. Passwords, cards and ID numbers stay with you.`); return "you"; }
    await office().mine.add({ label, value });
    return "you";
  }

  async function together(minutes: number, text: string, files: readonly string[]): Promise<string | null> {
    const known = new Set(tasks().map(({ id }) => id));
    const { now: started, later } = await office().tandem.start(text, minutes, files);
    if (later.length > 0) await say(`For later: ${later.join(", ")}`);
    if (started.length === 0) { await say("I found no job in that. Write what is on your plate."); return null; }
    const ours = tasks().filter(({ id, startedAt, status }) => !known.has(id) && !(status === "done" && startedAt === null)).map(({ id }) => id);
    if (ours.length > 0) await follower.order(ours);
    await show("together");
    return office().lift.get() ? "lift" : null;
  }

  /** Takes what a page asked for. It returns the page to show next. */
  const takers: Record<Wanted, (text: string, wanted: Waiting, files: readonly string[]) => Promise<string | null>> = {
    tell: async (text, { id }) => { if (!office().tell(id, text)) await say("That job is over, so it couldn’t hear you."); return `job:${id}`; },
    answer: (text, { id, more }) => answerJob(id, more, text),
    together: (text, { id }, files) => together(Number(id) || USUAL_MINUTES, text, files),
    goal: async (text) => { office().lift.startOn(text); return "lift"; },
    trouble: async (text) => { office().lift.answer(text); return "lift"; },
    detail: saveDetail,
    async about(text) {
      const { facts, noted } = await office().learned.introduce(text);
      await say([facts.length > 0 && `I’ll remember:\n${facts.map((fact) => `• ${fact}`).join("\n")}`, noted.length > 0 && `From now on: ${noted.join(", ")}`].filter(Boolean).join("\n\n") || "I found nothing new about you in that.");
      return "you";
    },
    writing: async (text) => { await office().settings.set({ writing: text.trim().slice(0, 2000) }); return "you"; },
    value: async (text, { id }) => { const item = detailBy(id); return item ? keepDetail(item.label, text.trim()) : "you"; },
    async time(text) { const at = readTime(text); if (!at) { await ask("time"); return null; } await office().settings.set({ checkInAt: at }); return "settings"; },
    treat: async (text) => { await office().settings.set({ treat: text.trim().slice(0, 60) }); return "settings"; },
    number: async (text) => { await say(await office().saveNumber(text) ? "Saved. You won’t have to look it up again." : "That doesn’t look like a phone number. Try all ten digits."); return null; },
  };

  const isWaiting = () => waiting !== null && now() - waiting.at < WAITS_MS;
  return {
    look: follower.look, order: follower.order, ask, show,
    kept: async (list: Parameters<typeof keptPage>[0], text: string) => { await board.post(keptPage(list, text)); },
    isFollowed: (id: string) => followed.has(id),
    /** When a page asked for words, and still waits for them. Null if none does. */
    waitsSince: () => (isWaiting() ? waiting!.at : null),
    async take(text: string, files: readonly string[]) {
      const wanted = waiting;
      waiting = null;
      if (!wanted) return;
      const next = await takers[wanted.what](text, wanted, files);
      if (next) await show(next);
    },
    async press(said: string, message?: number) {
      if (said.startsWith("new:")) { await show(said.slice(4)); return; }
      const [name, id = "", more = ""] = said.split(":");
      const next = Object.hasOwn(actions, name) ? await actions[name](id, more) : said;
      if (next) await show(next, message);
    },
    /** Opens a page from the menu. False if there is none with that name. */
    async command(name: string, rest: string): Promise<boolean> {
      waiting = null;
      const [, minutes, work = ""] = /^(?:(\d{1,2})\s*(?:min(?:utes?)?)?(?:\s+|$))?([\s\S]*)$/.exec(rest) ?? [];
      if (name === "together" && work) { const next = await together(Math.min(LONGEST_MINUTES, Number(minutes) || USUAL_MINUTES), work, []); if (next) await show(next); return true; }
      if (name === "stuck" && rest) { office().lift.startOn(rest); return show("lift"); }
      return ["menu", "help", "jobs", "left", "later", "together", "stuck", "sky", "you", "settings"].includes(name) && show(name);
    },
  };
}
export type App = ReturnType<typeof createApp>;
