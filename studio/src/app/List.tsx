import { AppWindow } from "lucide-react";
import { useNow } from "../shared/agent";
import { Order } from "../shared/Order";
import { clock, lengthOf, timeTaken } from "../shared/format";
import { State, StepLine } from "../shared/parts";
import { type Task, isActive, isOver, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { Files } from "./Files";
import type { Place } from "./usePlace";
import { readyWords } from "../../../agent/src/left-to";

const nameOf = (list: NonNullable<Task["list"]>) => (list.every(({ seconds }) => seconds !== null) ? "video" : "page");

/** The first of the tabs Kitefall opens: what to look at, in which order, and what is ready to go with it. */
export function List({ task, place, act, say }: { task: Task | undefined; place: Place; act: Act; say: (text: string) => void }) {
  const now = useNow(Boolean(task && isActive(task)));
  if (!task?.list?.length) {
    return (
      <main className="page none">
        <h1>This list isn’t here any more</h1>
        <p>Jobs you delete from the history take their list with them.</p>
        <button className="btn dark" type="button" onClick={() => place.go("/tasks")}>See all tasks</button>
      </main>
    );
  }
  const { id, list, result } = task;
  const left = list.filter(({ doneAt }) => doneAt === null);
  const [kind, seconds] = [nameOf(list), left.reduce((sum, page) => sum + (page.seconds ?? 0), 0)];
  const lead = left.length === 0 ? `You’ve been through all ${list.length}.` : `${left.length < list.length ? `${list.length - left.length} of ${list.length} done` : kind === "video" ? `${list.length} videos, in the order to watch them` : `${list.length} pages, the best first`}.${seconds > 0 ? ` ${lengthOf(seconds)} ${left.length < list.length ? "left" : "in all"}.` : ""}`;
  return (
    <main className="page reading">
      <h1>{task.title}</h1>
      <div className="opening">
        <p className="lead">{lead}</p>
        <button className="btn" type="button" onClick={() => void act("/api/open-list", { id })}><AppWindow size={16} strokeWidth={1.75} aria-hidden="true" />Open all as tabs</button>
      </div>
      <Order list={list} onTick={(index, isDone) => void act("/api/listed", { id, index, isDone })} />
      {!isOver(task) && <section><h2>Still working</h2><div className="still"><StepLine step={task.steps.at(-1) ?? { kind: "web", text: "Getting started", at: 0 }} isOneLine /><State status={shownStatus(task)} ready={readyWords(task).long} time={clock(timeTaken(task, now))} /></div></section>}
      {isOver(task) && Boolean(result?.files.length) && <section><h2>Made for you</h2><Files task={task} act={act} say={say} /></section>}
      {isOver(task) && <button className="btn more" type="button" onClick={() => place.set("task", id)}>{task.bench?.pages ? "Look inside, and see how it was done" : "See how it was done"}</button>}
    </main>
  );
}
