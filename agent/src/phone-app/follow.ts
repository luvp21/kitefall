import type { Board, Page } from "../line.ts";
import { type Task, isOver } from "../tasks.ts";
import { doing, orderPage, signOf } from "./job-pages.ts";

/** A page that was left open is not kept up to date for longer than this. */
const PAGE_MS = 10 * 60_000;
const WATCH_MS = 5 * 60_000;
const MOST_PAGES = 3;
type Followed = { message: number; render: () => Promise<Page | null> | Page | null; shown: string; until: number; /** Whether it has said its last word. */ isDone: () => boolean };
type Watched = { message: number; id: string; last: Buffer; until: number };
type Options = { board: Board; tasks: () => readonly Task[]; shot: (id: string) => Promise<Buffer | null>; now?: () => number };

const watchPage = (task: Task, isOn: boolean): Page => ({
  text: `${signOf(task)} *${task.title}*\n${doing(task)}`,
  rows: [[...(isOn ? [{ label: "Stop watching", say: "unlook" }] : []), { label: "Open the job", say: `new:job:${task.id}` }]],
});

/** Keeps what is in the chat true: orders until they are over, the page that is open, and a live picture of one window. */
export function createFollower({ board, tasks, shot, now = Date.now }: Options) {
  let orders: readonly Followed[] = [];
  let pages: readonly Followed[] = [];
  let watched: Watched | null = null;
  let isLooking = false;
  const shrug = (cause: Error) => console.warn("A message in the chat could not be brought up to date:", cause.message);

  async function refresh(item: Followed): Promise<Followed | null> {
    const isLast = item.isDone() || now() > item.until;
    const next = await item.render();
    if (!next) return null;
    const shown = JSON.stringify(next);
    // A failed change is not tried again with the same words, as the next one is seconds away.
    if (shown !== item.shown) await board.change(item.message, next).catch(shrug);
    return isLast ? null : { ...item, shown };
  }

  async function refreshPicture(item: Watched): Promise<Watched | null> {
    const task = tasks().find(({ id }) => id === item.id);
    if (!task) return null;
    const isLast = isOver(task) || now() > item.until;
    const picture = await shot(item.id) ?? item.last;
    if (isLast || !picture.equals(item.last)) await board.changePicture(item.message, picture, watchPage(task, !isLast)).catch(shrug);
    return isLast ? null : { ...item, last: picture };
  }

  async function look() {
    if (isLooking) return;
    isLooking = true;
    try {
      // Whatever was opened or closed meanwhile stays as it is, so only what is still there is replaced.
      for (const item of orders) { const next = await refresh(item); orders = orders.flatMap((old) => (old === item ? next ?? [] : [old])); }
      for (const item of pages) { const next = await refresh(item); pages = pages.flatMap((old) => (old === item ? next ?? [] : [old])); }
      const live = watched;
      if (live) { const next = await refreshPicture(live); if (watched === live) watched = next; }
    } finally { isLooking = false; }
  }

  return {
    look,
    /** Sends one message about new jobs, and keeps it true until they are over. */
    async order(ids: readonly string[], intro = "") {
      const mine = () => tasks().filter(({ id }) => ids.includes(id));
      const render = () => { const list = mine(); const { text, rows } = orderPage(list); return list.length > 0 ? { text: intro + text, rows } : null; };
      const first = render();
      const message = first && await board.post(first);
      if (first && message) orders = [...orders, { message, render, shown: JSON.stringify(first), until: Infinity, isDone: () => mine().every(isOver) }];
    },
    isOrder: (message: number) => orders.some((item) => item.message === message),
    /** Only the pages that were opened last are followed. */
    open(message: number, shown: Page, render: Followed["render"]) {
      pages = [...pages.filter((item) => item.message !== message), { message, render, shown: JSON.stringify(shown), until: now() + PAGE_MS, isDone: () => false }].slice(-MOST_PAGES);
    },
    leave(message: number) { pages = pages.filter((item) => item.message !== message); },
    /** False if this job has nothing to look at. */
    async watch(id: string): Promise<boolean> {
      const task = tasks().find((item) => item.id === id);
      const picture = task && await shot(id);
      if (!task || !picture) return false;
      const isOn = !isOver(task);
      const message = await board.postPicture(picture, watchPage(task, isOn));
      if (message && isOn) watched = { message, id, last: picture, until: now() + WATCH_MS };
      return true;
    },
    async unwatch() {
      const last = watched;
      watched = null;
      const task = last && tasks().find(({ id }) => id === last.id);
      if (last && task) await board.changePicture(last.message, last.last, watchPage(task, false)).catch(shrug);
    },
  };
}
export type Follower = ReturnType<typeof createFollower>;
