import { Check, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { type Arrival, type Hung, hungOf, sumUp } from "../../../agent/src/arrival";
import { untilNewYear } from "../../../agent/src/year";
import { Downloads } from "../shared/Downloads";
import { useNow } from "../shared/agent";
import { clock, soonAfter, timeTaken, when } from "../shared/format";
import { State } from "../shared/parts";
import { type Task, hasOpenStep, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { Line, type OnLine } from "./Line";

const STATUS = { new: "queued", next: "queued", working: "working", asks: "waiting", yours: "yours", cut: "done", failed: "failed" } as const;
const TONE = { new: "ours", next: "ours", working: "ours", asks: "yours", yours: "yours", cut: "ours", failed: "ours" } as const;
const things = (count: number) => `${count} ${count === 1 ? "thing" : "things"}`;

function itemOf(hung: Hung, task: Task | undefined, now: number, onOpen: (id: string) => void): OnLine {
  const { key, id, title, said, sentAt, state, minutes } = hung;
  const time = task?.startedAt ? clock(timeTaken(task, now)) : undefined;
  return {
    key, id, title, state, tone: TONE[state], days: task?.putOffDays ?? 0, slip: { text: said, when: when(sentAt) }, onOpen: task && (() => onOpen(id)),
    about: state === "cut" ? <span className="num">Cut loose in {time}</span> : <State status={STATUS[state]} ready={minutes ? `Your ${minutes} min` : undefined} time={state === "working" ? time : undefined} />,
  };
}

/** The jobs that were in what arrived. */
export const idsIn = (arrival: Arrival | null) => new Set(arrival?.sent.flatMap(({ taskIds }) => taskIds) ?? []);

/** What became of one of them, with the one thing the user may still want to do about it. */
function Outcome({ task, act, onOpen }: { task: Task; act: Act; onOpen: (id: string) => void }) {
  const step = hasOpenStep(task) ? task.result?.yourStep : null;
  return (
    <li>
      <State status={shownStatus(task)} />
      <div><button type="button" onClick={() => onOpen(task.id)}>{task.title}</button><p>{step ? step.text : task.result?.summary}</p></div>
      <div className="buttons">
        {!step && <Downloads task={task} />}
        {step && <button className="btn yes" type="button" onClick={() => void act("/api/lift", { order: "start", id: task.id })}>Start<small className="num">{step.minutes} min</small></button>}
        {step && <button className="btn cut" type="button" onClick={() => void act("/api/step", { id: task.id, isDone: true })} aria-label={`Done: ${step.text}`} title="It’s done, cut it loose"><Check size={16} strokeWidth={1.75} /></button>}
        {task.status === "failed" && <button className="btn" type="button" onClick={() => void act("/api/again", { id: task.id })}><RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />Try again</button>}
      </div>
    </li>
  );
}

/** Everything that waited for the laptop, on the line. The messages come first, then their jobs, and each one falls when it is done. */
export function Arrived({ arrival, tasks, act, onOpen }: { arrival: Arrival; tasks: Task[]; act: Act; onOpen: (id: string) => void }) {
  const hung = useMemo(() => hungOf(arrival, tasks), [arrival, tasks]);
  const end = sumUp(hung);
  const now = useNow(end === null);
  const ids = idsIn(arrival);
  const jobs = tasks.filter(({ id }) => ids.has(id));
  const lastEnd = Math.max(0, ...jobs.map(({ stepDoneAt, endedAt }) => stepDoneAt ?? endedAt ?? 0));
  const isUnread = hung.length > 0 && hung.every(({ state }) => state === "new");
  const left = hung.filter(({ state }) => state !== "cut").length;
  return (
    <section className="arrived" data-phase={isUnread ? "new" : end ? "over" : "going"}>
      <Line items={hung.map((item) => itemOf(item, tasks.find(({ id }) => id === item.id), now, onOpen))} year={untilNewYear()?.next ?? null} label="Sent while the laptop was closed" isLow />
      <div className="tells" role="status">
        <h1>{isUnread ? `You sent ${things(arrival.sent.length)} while the laptop was closed` : end ? end.title : `${left} still hanging`}</h1>
        <p>{isUnread ? "Finding the jobs in them." : end ? `${end.rest ? `${end.rest} ` : ""}${lastEnd > arrival.at ? soonAfter(lastEnd - arrival.at) : ""}` : `${things(hung.length)} from your phone`}</p>
      </div>
      {end && <ul className="outcomes">{jobs.map((task) => <Outcome key={task.id} task={task} act={act} onOpen={onOpen} />)}</ul>}
      {end && <button className="btn dark away" type="button" onClick={() => void act("/api/put-away", {})}>{end.rest ? "Put this away" : "Done"}</button>}
    </section>
  );
}
