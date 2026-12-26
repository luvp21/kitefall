import type { Bridge } from "../handed-tab.ts";
import type { Task, Tasks } from "../tasks.ts";
import type { Reporter, Result } from "../worker.ts";
import { matchChoices } from "./choices.ts";
import { type List, readList } from "./list.ts";
import type { Review } from "./plan.ts";
import { type Ready, type Save, type Shown, freshRows, learnRow, typeRows } from "./typing.ts";

/** Lists that were opened and never started are forgotten, the oldest first. */
const MOST_OPEN = 5;
const READ_MS = 5 * 60_000;

export type Opened = { id: string; name: string; headers: readonly string[]; rows: readonly (readonly string[])[]; left: number; sent: number };
type Open = { name: string; file: string; list: List; ready: Ready | null };
type Options = { folder: string; bridge: Pick<Bridge, "typeInTab">; add: Tasks["add"]; save: Save; read?: typeof readList; match?: typeof matchChoices };

export const nameOfList = (file: string) => file.split("/").at(-1)!.replace(/\.[^.]+$/, "");
export const hostOf = (site: string) => new URL(site).hostname.replace(/^www\./, "");

/** "Show it once": holds a list while the user shows how one row is typed, and then types the others. */
export function createDesk({ folder, bridge, add, save, read = readList, match = matchChoices }: Options) {
  let open: ReadonlyMap<string, Open> = new Map();
  const get = (id: string) => { const item = open.get(id); if (!item) throw new Error("That list isn’t open any more. Add it again."); return item; };

  /** The name is the one the user knows. The file itself may have got a number, if there was one like it. */
  async function openList(file: string, given = ""): Promise<Opened> {
    const name = given || nameOfList(file);
    const list = await read(folder, file, { signal: AbortSignal.timeout(READ_MS), onSending: () => { /* The panel says so before it sends the file. */ } });
    const id = crypto.randomUUID();
    open = new Map([...open, [id, { name, file, list, ready: null }] as const].slice(-MOST_OPEN));
    return { id, name, headers: list.headers, rows: list.rows, left: list.left, sent: list.sent };
  }

  /** Works out what the user did. Nothing is typed until they have seen it and said yes. */
  async function learn(id: string, shown: Shown): Promise<Review> {
    const item = get(id);
    const ready = await learnRow(item.list, shown, match);
    open = new Map([...open, [id, { ...item, ready }]]);
    return ready.review;
  }

  function start(id: string, tab: NonNullable<Task["tab"]>): number {
    const { ready, name } = get(id);
    if (!ready || ready.review.count === 0) throw new Error("There are no rows to do");
    if (new URL(ready.pattern.start).origin !== tab.site) throw new Error("That was shown on another website");
    const said = `Type the other ${ready.review.count} rows of “${name}” the way I showed.`;
    return add([{ title: `Type “${name}” into ${hostOf(tab.site)}`, details: said, rows: { id, name, site: tab.site, yoursMs: ready.tookMs, rows: freshRows(ready, "yours") } }], { said, tab }).length;
  }

  async function run(task: Task, report: Reporter, signal: AbortSignal): Promise<Result> {
    const item = open.get(task.rows!.id);
    if (!item?.ready || !task.tab) throw new Error("The list is gone");
    return typeRows({ list: item.list, ready: item.ready, start: task.rows!, page: bridge.typeInTab(task.tab, signal), language: task.note.language, report, signal, save });
  }

  return { open: openList, learn, start, run };
}
export type Desk = ReturnType<typeof createDesk>;
