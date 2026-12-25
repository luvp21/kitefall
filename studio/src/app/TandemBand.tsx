import { Timer, X } from "lucide-react";
import { useNow } from "../shared/agent";
import { clock, putOff } from "../shared/format";
import { type Tandem, type Task, hasOpenStep, isOver, workedOn } from "../shared/types";
import type { Act } from "./App";

const MINUTE = 60_000;
const BREAK_MINUTES = 5;
const LENGTHS = [10, 25, 50];
const jobs = (count: number) => `${count} ${count === 1 ? "job" : "jobs"}`;

/** Both sides of the work, with one clock between them. */
export function TandemBand({ tandem, tasks, act }: { tandem: Tandem; tasks: Task[]; act: Act }) {
  const { phase, minutes, startedAt, endsAt, yours } = tandem;
  const now = useNow(phase !== "over");
  const order = (name: "again" | "break" | "stop") => void act("/api/tandem", { order: name });
  const worked = workedOn(tasks, startedAt);
  const done = worked.filter((task) => task.status === "done" && !hasOpenStep(task));
  const nearly = worked.filter((task) => isOver(task) && hasOpenStep(task)).length;
  const waiting = worked.filter(({ status }) => status === "waiting").length;
  const own = tasks.find(({ id }) => id === yours?.taskId);
  const isYoursDone = Boolean(own?.stepDoneAt);

  if (phase === "over") {
    const off = [...done, ...(own && isYoursDone ? [own] : [])];
    const days = off.reduce((sum, { putOffDays }) => sum + putOffDays, 0);
    return (
      <section className="tandem" data-phase={phase} aria-label="How it went">
        <div className="sum">
          <div>
            <h2>{off.length > 0 ? `${jobs(off.length)} off your pile${days > 0 ? `, put off ${putOff(days)} in all` : ""}.` : nearly > 0 ? `${jobs(nearly)} down to one small step.` : "Nothing finished this time. It’s all still here."}</h2>
            <p>{done.length > 0 && `Kitefall did ${done.length}. `}{nearly > 0 && off.length > 0 && `${jobs(nearly)} down to one small step. `}{yours && (isYoursDone ? `You did “${yours.title}”.` : `“${yours.title}” is still on your list.`)}</p>
          </div>
          <button className="btn dark" type="button" onClick={() => order("again")}>Another {minutes} min</button>
          <button className="round" type="button" onClick={() => order("stop")} aria-label="Close"><X size={18} strokeWidth={1.75} /></button>
        </div>
      </section>
    );
  }
  const isFocus = phase === "focus";
  const length = (isFocus ? minutes : BREAK_MINUTES) * MINUTE;
  const left = Math.max(0, endsAt - now);
  const passed = Math.min(1, 1 - left / length);
  return (
    <section className="tandem" data-phase={phase} aria-label={isFocus ? "Working together" : "Break"}>
      <div className="row">
        <div className="side"><b>{yours?.title ?? "Nothing but the yeses"}</b><span>{isYoursDone ? "You, done" : yours ? "You" : "Yours to do"}</span></div>
        <div className="clock">
          <strong className="num" role="timer">{clock(left)}</strong>
          <button type="button" onClick={() => order(isFocus ? "break" : "stop")}>{isFocus ? "Take the break now" : "End the break"}</button>
        </div>
        <div className="side">
          <b>{done.length} of {jobs(worked.length)} done</b>
          {waiting > 0 && !isFocus ? <span className="asks">{waiting === 1 ? "One needs" : `${waiting} need`} your yes</span> : <span>Kitefall{waiting > 0 && `, ${waiting} saved for your break`}</span>}
        </div>
      </div>
      <i className="passed" style={{ transform: `scaleX(${passed})` }} aria-hidden="true" />
      <i className="knot" style={{ transform: `translateX(${passed * 100}%)` }} aria-hidden="true" />
    </section>
  );
}

/** Turns the next message into a stretch of working together. */
export function TogetherSwitch({ minutes, onChange }: { minutes: number | null; onChange: (minutes: number | null) => void }) {
  return (
    <div className="together" role="group" aria-label="Work together">
      {minutes === null
        ? <button type="button" onClick={() => onChange(25)}><Timer size={16} strokeWidth={1.5} aria-hidden="true" />Work on it together, 25 min</button>
        : <>{LENGTHS.map((length) => <button type="button" key={length} aria-pressed={minutes === length} onClick={() => onChange(length)}>{length} min</button>)}<button type="button" onClick={() => onChange(null)}>Not now</button></>}
    </div>
  );
}
