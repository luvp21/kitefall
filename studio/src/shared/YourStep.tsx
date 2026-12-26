import { Check } from "lucide-react";
import { canRemind, dueIn, putOff } from "./format";
import type { Task } from "./types";

/** The one small thing Kitefall couldn't do itself. Ticking it is what really finishes the job. */
export function YourStep({ task, onTick, onStart, hasTitle = false }: { task: Task; onTick: (isDone: boolean) => void; onStart?: () => void; hasTitle?: boolean }) {
  const step = task.result?.yourStep;
  if (!step) return null;
  const isDone = task.stepDoneAt !== null;
  const due = isDone ? null : dueIn(task.due);
  return (
    <div className="last-step" data-done={isDone}>
      <button className="tick" type="button" role="checkbox" aria-checked={isDone} onClick={() => onTick(!isDone)} aria-label={`Done: ${step.text}`}><Check size={12} strokeWidth={3} aria-hidden="true" /></button>
      <div>
        <b>{hasTitle ? task.title : isDone ? "All done" : step.minutes === 0 ? "Yours to do" : `Your ${step.minutes === 1 ? "minute" : `${step.minutes} minutes`}`}</b>
        <p>{step.text}</p>
        {due && <p className="muted">{due}{!hasTitle && canRemind(step.lastDate) && ". Kitefall reminds you the day before"}</p>}
      </div>
      {hasTitle && <span className="meta num">{[step.minutes > 0 && `${step.minutes} min`, task.putOffDays > 0 && `put off ${putOff(task.putOffDays)}`].filter(Boolean).join(", ")}</span>}
      {onStart && !isDone && <button className="btn" type="button" onClick={onStart}>Get me started</button>}
    </div>
  );
}
