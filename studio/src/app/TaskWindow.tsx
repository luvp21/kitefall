import { Square } from "lucide-react";
import { useNow, useWindowPicture } from "../shared/agent";
import { Bench, hasBench } from "../shared/Bench";
import { clock, timeTaken } from "../shared/format";
import { Ask, Kept, State, StepLine } from "../shared/parts";
import { type Task, isActive, isOver } from "../shared/types";
import type { Act } from "./App";

const LINES = 12;
const LINES_WITH_OUTPUT = 6;
const OUTPUT_LINES = 5;

/** One job, as big as the board allows: its Chrome window live, the files and tests it is working on, or its steps until there is either. */
export function TaskWindow({ task, act, onOpen }: { task: Task; act: Act; onOpen: (id: string) => void }) {
  const picture = useWindowPicture(task.id, isActive(task));
  const now = useNow(isActive(task));
  const step = task.steps.at(-1);
  // What was made matters more than the website it came from.
  const isOnBench = Boolean(task.bench?.pages || task.bench?.draft) || (!picture && hasBench(task.bench));
  const isThinking = task.status === "working" && task.bench?.draft === "";
  const output = isOver(task) ? "" : task.bench?.output.split("\n").slice(-OUTPUT_LINES).join("\n");
  const time = task.startedAt ? clock(timeTaken(task, now)) : undefined;
  return (
    <article className="window" data-window={task.id} data-status={task.status}>
      <header>
        <h2><button type="button" onClick={() => onOpen(task.id)}>{task.title}</button></h2>
        <State status={task.status} time={time} />
        {!isOver(task) && <button className="round small" type="button" onClick={() => void act("/api/stop", { id: task.id })} aria-label={`Stop “${task.title}”`} title="Stop"><Square size={12} strokeWidth={1.75} fill="currentColor" /></button>}
      </header>
      <div className="view" data-asks={Boolean(task.question)}>
        {isOnBench && task.bench
          ? <Bench id={task.id} bench={task.bench} />
          : picture ? <img src={picture} alt="" />
          : isOver(task) && task.result?.details ? <Kept text={task.result.details} />
          : <ol className="lines">{task.steps.slice(output ? -LINES_WITH_OUTPUT : -LINES).map((line) => <li key={line.at + line.text}><StepLine step={line} /></li>)}{task.steps.length === 0 && !isOver(task) && <li className="quiet">{task.status === "queued" ? "Starts when a place frees up." : "Reading the job…"}</li>}{output && <li><pre className="peek">{output}</pre></li>}</ol>}
        {task.question && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => void act("/api/answer", { id: task.id, answer })} />}
      </div>
      {(isOver(task) || picture || isOnBench || isThinking) && <footer>{isOver(task) ? <p>{task.result?.summary || "You stopped this one."}</p> : isThinking ? <span className="step thinking">Thinking it through…</span> : step ? <StepLine step={step} isOneLine /> : <span className="step">Getting started</span>}</footer>}
    </article>
  );
}
