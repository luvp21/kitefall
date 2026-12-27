import { Drawer } from "@astryxdesign/core/Drawer";
import { AppWindow, Check, Circle, LoaderCircle, Play, RotateCcw, Trash2, X } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { loadTask, useNow, useWindowPicture } from "../shared/agent";
import { Bench, hasBench } from "../shared/Bench";
import { CheckList, Facts, Learned } from "../shared/Crew";
import { Order } from "../shared/Order";
import { RowsView } from "../shared/Rows";
import { YourStep } from "../shared/YourStep";
import { clock, putOff, timeTaken, when } from "../shared/format";
import { Ask, Kept, State, StepLine } from "../shared/parts";
import { type Plan, type Task, isActive, isOver, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { Files } from "./Files";
import { readyWords } from "../../../agent/src/left-to";

const PLAN_SIGNS = { done: Check, doing: LoaderCircle, todo: Circle };
function PlanSteps({ plan }: { plan: Plan }) {
  return <ol className="plan-steps">{plan.steps.map(({ text, state }, index) => { const Sign = PLAN_SIGNS[state]; return <li key={index + text} data-state={state}><Sign size={16} strokeWidth={state === "done" ? 2 : 1.5} aria-label={state === "done" ? "Done" : state === "doing" ? "Now" : "Not yet"} /><span>{text}</span></li>; })}</ol>;
}

/** Changes a job while it is going on. It hears it before its next move. */
function Tell({ task, act }: { task: Task; act: Act }) {
  const [text, setText] = useState("");
  const submit = async (event: FormEvent) => { event.preventDefault(); if (text.trim() && await act("/api/tell", { id: task.id, text: text.trim() })) setText(""); };
  return <form className="tell" onSubmit={(event) => void submit(event)}><input className="field" value={text} onChange={(event) => setText(event.target.value)} aria-label="Change something about this job" placeholder="Change something, such as the budget" /><button className="btn" type="submit" disabled={!text.trim()}>Tell it</button></form>;
}

function Detail({ task, act, say, onClose }: { task: Task; act: Act; say: (text: string) => void; onClose: () => void }) {
  const picture = useWindowPicture(task.id, isActive(task));
  const now = useNow(isActive(task));
  const [saved, setSaved] = useState<Task | null>(null);
  const isFinished = isOver(task);
  useEffect(() => { if (isFinished) loadTask(task.id).then(setSaved, (cause: Error) => say(cause.message)); }, [task.id, isFinished, say]);
  const steps = isFinished ? saved?.steps : task.steps;
  const bench = saved?.bench ?? task.bench;
  const helpers = saved?.helpers ?? task.helpers;

  return (
    <div className="detail">
      <header>
        <State status={shownStatus(task)} ready={readyWords(task).long} time={task.startedAt ? clock(timeTaken(task, now)) : undefined} />
        <button className="round" type="button" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={1.75} /></button>
      </header>
      <h2>{task.title}</h2>
      <p className="muted">{when(task.addedAt)}{task.tab && `, on ${new URL(task.tab.site).hostname}`}{task.note.from === "phone" && ", from your phone"}{task.note.from === "whatsapp" && ", from WhatsApp"}{task.putOffDays > 0 && `, put off for ${putOff(task.putOffDays)}`}</p>
      {task.result?.summary && <p className="summary">{task.result.summary}</p>}
      {Boolean(task.result?.files.length) && <section><h3>Files</h3><Files task={task} act={act} say={say} /></section>}
      <YourStep task={task} onTick={(isDone) => void act("/api/step", { id: task.id, isDone })} />
      <Learned task={task} act={act} />
      {task.list && (
        <section>
          <h3>In this order</h3>
          <Order isSmall list={task.list} onTick={(index, isDone) => void act("/api/listed", { id: task.id, index, isDone })} />
          <button className="btn" type="button" onClick={() => void act("/api/open-list", { id: task.id })}><AppWindow size={16} strokeWidth={1.75} aria-hidden="true" />{task.list.length === 1 ? "Open it" : "Open all as tabs"}</button>
        </section>
      )}
      {task.rows && <RowsView rows={task.rows} tookMs={isFinished ? timeTaken(task) : undefined} />}
      {!task.rows && task.result?.details && <Kept text={task.result.details} />}
      {task.question && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => act("/api/answer", { id: task.id, answer })} />}
      {!isFinished && <Tell task={task} act={act} />}
      {picture && <img className="last" src={picture} alt={isFinished ? "The window as Kitefall left it" : "The window right now"} />}
      {(bench?.pages || !picture) && hasBench(bench) && <Bench id={task.id} bench={bench} />}
      {task.check && <section><CheckList check={task.check} plan={task.plan} /></section>}
      {task.plan && <section><h3>The plan</h3><PlanSteps plan={task.plan} /></section>}
      {helpers && helpers.length > 0 && <section><h3>What the helpers found</h3><Facts helpers={helpers} /></section>}
      {task.note.text && <section><h3>What you said</h3><blockquote>{task.note.text}</blockquote></section>}
      {steps && steps.length > 0 && <section><h3>{steps.length === 1 ? "1 step" : `${steps.length} steps`}</h3><ol className="steps">{steps.map((step) => <li key={step.at + step.text}><StepLine step={step} hasDetail /><time className="num">{clock(step.at - (task.startedAt ?? step.at))}</time></li>)}</ol></section>}
      {isFinished && (
        <footer>
          {task.wasCutOff && !task.tab && <button className="btn dark" type="button" onClick={async () => { if (await act("/api/carry-on", { id: task.id })) onClose(); }}><Play size={16} strokeWidth={1.75} aria-hidden="true" />Carry on</button>}
          {!task.tab && <button className="btn" type="button" onClick={async () => { if (await act("/api/again", { id: task.id })) onClose(); }}><RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />Do it again</button>}
          <button className="btn" type="button" onClick={async () => { if (await act("/api/forget", { ids: [task.id] })) onClose(); }}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Delete from history</button>
        </footer>
      )}
    </div>
  );
}

export function TaskDetail({ task, ...rest }: { task: Task | null; act: Act; say: (text: string) => void; onClose: () => void }) {
  // The last task stays drawn while the drawer slides away.
  const last = useRef(task);
  if (task) last.current = task;
  return (
    <Drawer isOpen={Boolean(task)} onOpenChange={(isOpen) => { if (!isOpen) rest.onClose(); }} label={last.current?.title ?? "Task"} width={480} padding={0}>
      {last.current && <Detail key={last.current.id} task={last.current} {...rest} />}
    </Drawer>
  );
}
