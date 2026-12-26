import { Check, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { QUESTION } from "../../../agent/src/pitch";
import { readyWords } from "../../../agent/src/left-to";
import { clock, comingUp, putOff, timeTaken, waitsFor } from "../shared/format";
import { State } from "../shared/parts";
import { type Later, type Task, hasOpenStep, isOver, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { Line, type OnLine } from "./Line";

const LATELY = 4;
const SOON = 3;
/** Jobs people really put off, that need nothing but the laptop. Pressing one only fills the box. */
const STARTERS = ["Write my leave application for Monday, two days, family function", "Find three good pressure cookers under ₹2,500 and compare them", "Make five slides on photosynthesis for class 9", "Remind me to call Mumma at 8"];
const minutesOf = ({ result }: Task) => result?.yourStep?.minutes ?? 0;

/** The small steps that are left to the user, the quickest one first, because that is the one to start with. */
function stepsOf(tasks: readonly Task[], startedId: string | null | undefined, act: Act, onOpen: (id: string) => void): OnLine[] {
  return tasks.filter(hasOpenStep).sort((a, b) => minutesOf(a) - minutesOf(b)).map((task) => {
    const step = task.result?.yourStep;
    return {
      key: task.id, id: task.id, title: task.title, state: "yours", tone: "yours", days: task.putOffDays, onOpen: () => onOpen(task.id),
      about: <>{task.putOffDays > 0 && <span className="since">Put off {putOff(task.putOffDays)}</span>}{step?.text.replace(/\.$/, "")}</>,
      actions: (
        <div className="buttons">
          {startedId !== task.id && <button className="btn small" type="button" onClick={() => void act("/api/lift", { order: "start", id: task.id })} aria-label={`Start: ${step?.text}, about ${step?.minutes} min`}>Start<small className="num">{step?.minutes} min</small></button>}
          <button className="btn small cut" type="button" onClick={() => void act("/api/step", { id: task.id, isDone: true })} aria-label={`Done: ${step?.text}`} title="It’s done, cut it loose"><Check size={16} strokeWidth={1.75} /></button>
        </div>
      ),
    };
  });
}

type Props = { tasks: Task[]; later: Later[]; startedId: string | null | undefined; act: Act; onOpen: (id: string) => void; onAll: () => void; onStarter: (text: string) => void; phone: string | null; children: ReactNode };
/** What still hangs over the user, the place to hand something over, and what became of the rest. */
export function Home({ tasks, later, startedId, act, onOpen, onAll, onStarter, phone, children }: Props) {
  const left = stepsOf(tasks, startedId, act, onOpen);
  const lately = tasks.filter((task) => isOver(task) && !hasOpenStep(task) && !task.isRoutine).slice(-LATELY).reverse();
  const soon = later.slice(0, SOON);
  const isNew = tasks.length + later.length === 0;
  return (
    <>
      <Line items={left} label={left.length > 0 ? "Only these need you" : "Nothing is hanging over you"} />
      <div className="ask-side">
        <h1>{QUESTION}</h1>
        {children}
        {phone && <p className="tip">Out somewhere? Send it to Kitefall on {phone}, like a note to yourself. It’s on this line when you open the laptop.</p>}
      </div>
      <aside className="lately">
        {isNew && <section><h2>Things people put off</h2><ul>{STARTERS.map((text) => <li key={text}><button type="button" onClick={() => onStarter(text)}><span>{text}</span></button></li>)}</ul><p className="tip">New here? <a href="/you">Tell it about yourself</a> once, and it won’t ask for your name again.</p></section>}
        {soon.length > 0 && <section><h2>Coming up</h2><ul>{soon.map(({ id, title, next, moment, isOnce }) => <li key={id}><button type="button" onClick={onAll}><span>{title}</span><small className="num">{moment ? waitsFor(moment, isOnce) : next ? comingUp(next) : ""}</small></button></li>)}</ul></section>}
        {lately.length > 0 && (
          <section><h2>Lately</h2><ul>{lately.map((task) => (
            <li key={task.id}>
              <button type="button" onClick={() => onOpen(task.id)}><span>{task.title}</span><State status={shownStatus(task)} ready={readyWords(task).short} time={task.status === "done" && task.startedAt ? clock(timeTaken(task)) : undefined} /></button>
              {task.status === "failed" && <button className="round small" type="button" onClick={() => void act("/api/again", { id: task.id })} aria-label={`Try “${task.title}” again`} title="Try again"><RotateCcw size={16} strokeWidth={1.75} /></button>}
            </li>
          ))}</ul></section>
        )}
      </aside>
    </>
  );
}
