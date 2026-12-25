import { Drawer } from "@astryxdesign/core/Drawer";
import { AppWindow, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadTask, useNow, useWindowPicture } from "../shared/agent";
import { Bench, hasBench } from "../shared/Bench";
import { Order } from "../shared/Order";
import { YourStep } from "../shared/YourStep";
import { clock, putOff, timeTaken, when } from "../shared/format";
import { Ask, Kept, State, StepLine } from "../shared/parts";
import { type Task, isActive, isOver, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { Files } from "./Files";

function Detail({ task, act, say, onClose }: { task: Task; act: Act; say: (text: string) => void; onClose: () => void }) {
  const picture = useWindowPicture(task.id, isActive(task));
  const now = useNow(isActive(task));
  const [saved, setSaved] = useState<Task | null>(null);
  const isFinished = isOver(task);
  useEffect(() => { if (isFinished) loadTask(task.id).then(setSaved, (cause: Error) => say(cause.message)); }, [task.id, isFinished, say]);
  const steps = isFinished ? saved?.steps : task.steps;
  const bench = saved?.bench ?? task.bench;

  return (
    <div className="detail">
      <header>
        <State status={shownStatus(task)} time={task.startedAt ? clock(timeTaken(task, now)) : undefined} />
        <button className="round" type="button" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={1.75} /></button>
      </header>
      <h2>{task.title}</h2>
      <p className="muted">{when(task.addedAt)}{task.tab && `, on ${new URL(task.tab.site).hostname}`}{task.note.from === "phone" && ", from WhatsApp"}{task.putOffDays > 0 && `, put off for ${putOff(task.putOffDays)}`}</p>
      {task.result?.summary && <p className="summary">{task.result.summary}</p>}
      <YourStep task={task} onTick={(isDone) => void act("/api/step", { id: task.id, isDone })} />
      {task.list && (
        <section>
          <h3>In this order</h3>
          <Order isSmall list={task.list} onTick={(index, isDone) => void act("/api/listed", { id: task.id, index, isDone })} />
          <button className="btn" type="button" onClick={() => void act("/api/open-list", { id: task.id })}><AppWindow size={16} strokeWidth={1.75} aria-hidden="true" />{task.list.length === 1 ? "Open it" : "Open all as tabs"}</button>
        </section>
      )}
      {task.result?.details && <Kept text={task.result.details} />}
      {task.question && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => void act("/api/answer", { id: task.id, answer })} />}
      {picture && <img className="last" src={picture} alt={isFinished ? "The window as Kitefall left it" : "The window right now"} />}
      {(bench?.pages || !picture) && hasBench(bench) && <Bench id={task.id} bench={bench} />}
      {Boolean(task.result?.files.length) && <section><h3>Files</h3><Files task={task} act={act} say={say} /></section>}
      {task.note.text && <section><h3>What you said</h3><blockquote>{task.note.text}</blockquote></section>}
      {steps && steps.length > 0 && <section><h3>{steps.length === 1 ? "1 step" : `${steps.length} steps`}</h3><ol className="steps">{steps.map((step) => <li key={step.at + step.text}><StepLine step={step} hasDetail /><time className="num">{clock(step.at - (task.startedAt ?? step.at))}</time></li>)}</ol></section>}
      {isFinished && (
        <footer>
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
