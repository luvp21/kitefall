import { Check } from "lucide-react";
import { Kite, smallSizeOf } from "../shared/Kite";
import { clock, putOff, timeTaken, waitsFor } from "../shared/format";
import { State } from "../shared/parts";
import { type Later, type Task, hasOpenStep, shownStatus } from "../shared/types";
import type { Act } from "./App";
import { useLastSeen } from "./lastSeen";
import { readyWords } from "../../../agent/src/left-to";

const MOST = 4;
const RECENT = 4;
/** Where the kites sit on the thread. The rows in live.css have the same height. */
const FIRST = 160;
const ROW = 112;
const MIDDLE = 32;
const SWAY = 7;
const LOOSE_END = 84;
const NOTHING_TIED = 196;
const placeOf = (index: number) => ({ x: MIDDLE + (index % 2 ? SWAY : -SWAY), y: FIRST + index * ROW });

/** One thread from the top of the page, through every kite, with a loose end. */
function Thread({ count }: { count: number }) {
  const stops = [{ x: MIDDLE, y: 0 }, ...Array.from({ length: count }, (_, index) => placeOf(index))];
  const curves = stops.slice(1).map(({ x, y }, index) => { const from = stops[index]; const half = (from.y + y) / 2; return `C${from.x} ${half} ${x} ${half} ${x} ${y}`; });
  const drop = count === 0 ? NOTHING_TIED : 0;
  const end = stops[stops.length - 1].y + drop + LOOSE_END;
  return <svg className="thread" width={MIDDLE * 2} height={end + 8} aria-hidden="true"><path d={`M${MIDDLE} 0${curves.join("")}${drop ? `c-10 ${drop / 3} 8 ${(drop * 2) / 3} 0 ${drop}` : ""}c0 26-13 32-8 50s14 16 5 32`} /></svg>;
}

function Tied({ task, index, act, isStarted }: { task: Task; index: number; act: Act; isStarted: boolean }) {
  const size = smallSizeOf(task.putOffDays);
  const cloth = useLastSeen(task.id, size);
  const step = task.result?.yourStep;
  if (!step) return null;
  return (
    <li>
      <span className="cloth" ref={cloth} style={{ marginLeft: placeOf(index).x - size / 2 }}><Kite id={task.id} tone="yours" size={size} /></span>
      <div>
        <b>{task.title}</b>
        <p>{step.text}</p>
        <span className="num">{step.minutes} min left{task.putOffDays > 0 && `, put off ${putOff(task.putOffDays)}`}</span>
      </div>
      {!isStarted && <button className="btn" type="button" onClick={() => void act("/api/lift", { order: "start", id: task.id })} aria-label={`Start: ${step.text}`}>Start</button>}
      <button className="round" type="button" onClick={() => void act("/api/step", { id: task.id, isDone: true })} aria-label={`Done: ${step.text}`} title="It’s done, cut it loose"><Check size={18} strokeWidth={1.75} /></button>
    </li>
  );
}

type Props = { tasks: Task[]; later: Later[]; startedId: string | null | undefined; act: Act; onOpen: (id: string) => void; onAll: () => void };
/** What still hangs over the user, the quickest one first, because that is the one to start with. */
export function Pile({ tasks, later, startedId, act, onOpen, onAll }: Props) {
  const left = tasks.filter(hasOpenStep).sort((a, b) => (a.result?.yourStep?.minutes ?? 0) - (b.result?.yourStep?.minutes ?? 0));
  const shown = left.slice(0, MOST);
  if (shown.length > 0) {
    return (
      <section className="pile" aria-labelledby="pile">
        <Thread count={shown.length} />
        <h2 id="pile">Only these need you</h2>
        <ol>{shown.map((task, index) => <Tied key={task.id} task={task} index={index} act={act} isStarted={startedId === task.id} />)}</ol>
        {left.length > shown.length && <button className="more" type="button" onClick={onAll}>{left.length - shown.length} more</button>}
      </section>
    );
  }
  const waiting = later.filter(({ moment }) => moment).slice(0, RECENT);
  return (
    <section className="pile" data-empty="true" aria-labelledby="pile">
      <Thread count={0} />
      <h2 id="pile">{waiting.length > 0 ? "Waiting for the right moment" : "Nothing is hanging over you"}</h2>
      {waiting.length > 0
        ? <ul>{waiting.map(({ id, title, moment, isOnce }) => <li key={id}><button type="button" onClick={onAll}><span>{title}</span><small>{moment && waitsFor(moment, isOnce)}</small></button></li>)}</ul>
        : tasks.length === 0
        ? <p>Hand over a job and Kitefall does the work. If one small step has to be yours, it hangs here.</p>
        : <ul>{tasks.slice(-RECENT).reverse().map((task) => <li key={task.id}><button type="button" onClick={() => onOpen(task.id)}><span>{task.title}</span><State status={shownStatus(task)} ready={readyWords(task).short} time={task.startedAt ? clock(timeTaken(task)) : undefined} /></button></li>)}</ul>}
    </section>
  );
}
