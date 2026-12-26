import { AppWindow, Square } from "lucide-react";
import { useNow, useWindowPicture } from "../shared/agent";
import { Bench, hasBench } from "../shared/Bench";
import { CheckList, CheckedLine, Helpers, Learned, PlanLine } from "../shared/Crew";
import { Downloads } from "../shared/Downloads";
import { Order } from "../shared/Order";
import { RowsView } from "../shared/Rows";
import { YourStep } from "../shared/YourStep";
import { clock, dueIn, putOff, timeTaken } from "../shared/format";
import { Ask, Kept, State, StepLine } from "../shared/parts";
import { type Task, hasOpenStep, isActive, isOver, linesOf, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { readyWords } from "../../../agent/src/left-to";

const LINES = 12;
const LINES_WITH_OUTPUT = 6;
const OUTPUT_LINES = 5;
/** The ticks stay up for a moment, or nobody would see them before the result takes their place. */
const CHECK_STAYS_MS = 6000;

/** One job, as big as the board allows: its Chrome window live, the files and tests it is working on, or its steps until there is either. */
export function TaskWindow({ task, act, onOpen, isStarted, isHeld, waitsFor }: { task: Task; act: Act; onOpen: (id: string) => void; isStarted: boolean; isHeld: boolean; waitsFor?: string }) {
  const picture = useWindowPicture(task.id, isActive(task));
  const isJustChecked = task.check !== null && task.endedAt !== null && Date.now() - task.endedAt < CHECK_STAYS_MS;
  const now = useNow(isActive(task) || isJustChecked);
  const lastStep = task.steps.at(-1);
  const steps = linesOf(task);
  const step = task.result?.yourStep;
  // What was made matters more than the website it came from.
  const isOnBench = !task.rows && (Boolean(task.bench?.pages || task.bench?.draft) || (!picture && hasBench(task.bench)));
  const isOnCheck = task.check !== null && (task.check.state === "checking" || isJustChecked);
  // They stay in view until the job itself moves on.
  const isWithHelpers = !isOver(task) && Boolean(task.helpers?.length) && (lastStep?.kind === "crew" || task.helpers?.some(({ state }) => state === "working"));
  const isThinking = task.status === "working" && task.bench?.draft === "";
  const output = isOver(task) ? "" : task.bench?.output.split("\n").slice(-OUTPUT_LINES).join("\n");
  const time = task.startedAt ? clock(timeTaken(task, now)) : undefined;
  return (
    <article className="window" data-window={task.id} data-status={isHeld && task.question ? "held" : task.status}>
      <header>
        <h2><button type="button" onClick={() => onOpen(task.id)}>{task.title}</button></h2>
        {!isOver(task) && dueIn(task.due) && <span className="muted due">{dueIn(task.due)}</span>}
        {isHeld && task.question ? <span className="muted held">Saved for your break</span> : <State status={shownStatus(task)} ready={readyWords(task).long} time={time} />}
        {!isOver(task) && <button className="round small" type="button" onClick={() => void act("/api/stop", { id: task.id })} aria-label={`Stop “${task.title}”`} title="Stop"><Square size={12} strokeWidth={1.75} fill="currentColor" /></button>}
      </header>
      {task.plan && !isOver(task) && <PlanLine plan={task.plan} />}
      <div className="view" data-asks={Boolean(task.question) && !isHeld}>
        {isOnCheck && task.check ? <CheckList check={task.check} plan={task.plan} />
          : isWithHelpers && task.helpers ? <Helpers helpers={task.helpers} now={now} />
          : isOnBench && task.bench
          ? <Bench id={task.id} bench={task.bench} />
          : task.rows && picture && !isOver(task) ? <><img src={picture} alt="" />{(!task.question || isHeld) && <RowsView rows={task.rows} isStrip />}</>
          : task.rows ? <RowsView rows={task.rows} tookMs={isOver(task) ? timeTaken(task) : undefined} />
          : picture ? <img src={picture} alt="" />
          : task.list ? <Order isSmall list={task.list} onTick={(index, isDone) => void act("/api/listed", { id: task.id, index, isDone })} />
          : isOver(task) && task.result?.details ? <Kept text={task.result.details} />
          : <ol className="lines">{steps.slice(output ? -LINES_WITH_OUTPUT : -LINES).map((line) => <li key={line.at + line.text}><StepLine step={line} /></li>)}{task.steps.length === 0 && <li className="quiet">{isOver(task) ? "Stopped before the first step" : task.status === "queued" ? (waitsFor ? `Waits for “${waitsFor}”` : "Starts when a place frees up") : "Reading the job…"}</li>}{output && <li><pre className="peek">{output}</pre></li>}</ol>}
        {task.question && !isHeld && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => void act("/api/answer", { id: task.id, answer })} />}
      </div>
      {(isOver(task) || picture || isOnBench || isThinking) && <footer>{isOver(task) ? <>{task.status === "done" && task.putOffDays > 0 && <h3>Put off {putOff(task.putOffDays)}. {step && hasOpenStep(task) ? `Down to ${step.minutes} ${step.minutes === 1 ? "minute" : "minutes"}.` : <>Done in <span className="num">{time}</span>.</>}</h3>}<p>{task.result?.summary || (task.wasCutOff ? "Kitefall was closed in the middle of this one." : "You stopped this one.")}</p><CheckedLine check={task.check} /><Learned task={task} act={act} /><Downloads task={task} />{task.list && <button className="btn tabs" type="button" onClick={() => void act("/api/open-list", { id: task.id })}><AppWindow size={16} strokeWidth={1.75} aria-hidden="true" />{task.list.length === 1 ? "Open it" : `Open all ${task.list.length} as tabs`}</button>}<YourStep task={task} onTick={(isDone) => void act("/api/step", { id: task.id, isDone })} onStart={isStarted ? undefined : () => void act("/api/lift", { order: "start", id: task.id })} /></> : isThinking ? <span className="step thinking">Thinking it through…</span> : lastStep ? <StepLine step={lastStep} isOneLine /> : <span className="step">Getting started</span>}</footer>}
    </article>
  );
}
