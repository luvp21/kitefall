import { Volume2 } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Composer } from "../shared/Composer";
import { YourStep } from "../shared/YourStep";
import { State } from "../shared/parts";
import { noteAfter, post } from "../shared/agent";
import { timeTaken, clock } from "../shared/format";
import { type Given, type Lift, type Tandem, type Task, hasOpenStep, isLeftToUser, isOver, shownStatus } from "../shared/types";
import { useMic } from "../shared/useMic";
import { flying } from "../../../agent/src/sky";
import { Air } from "./Air";
import type { Act } from "./App";
import { LiftCard } from "./LiftCard";
import { TandemBand, TogetherSwitch } from "./TandemBand";
import { TaskWindow } from "./TaskWindow";
import { type Anchor, flyStrings } from "./strings";

const SHOWN_AT_ONCE = 4;
const STAYS_FOR_MS = 30 * 60_000;
const RECENT = 3;
const KNOT = 5;
const LANE_EDGE = 5;
/** Either side of the question, clear of the words. */
const HOME_SPOTS = [{ x: 9, y: 16 }, { x: 91, y: 12 }, { x: 15, y: 52 }, { x: 86, y: 50 }];

/** Everything still going, plus the rest of the last message, until it is old news. */
function pickCurrent(all: Task[]): Task[] {
  const tasks = all.filter((task) => !isLeftToUser(task));
  const lastNote = tasks.at(-1)?.note.id;
  const isRecent = tasks.some((task) => task.note.id === lastNote && (!isOver(task) || Date.now() - (task.endedAt ?? 0) < STAYS_FOR_MS));
  const current = tasks.filter((task) => !isOver(task) || (isRecent && task.note.id === lastNote));
  if (current.length <= SHOWN_AT_ONCE) return current;
  // With more jobs than places, finished ones make room first.
  const unfinished = current.filter((task) => !isOver(task));
  const finished = current.filter(isOver).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, Math.max(0, SHOWN_AT_ONCE - unfinished.length));
  return current.filter((task) => unfinished.includes(task) || finished.includes(task));
}

function readAnchors(stage: HTMLElement, tasks: Task[], isFocus: boolean): Anchor[] {
  const area = stage.getBoundingClientRect();
  const composer = (stage.querySelector(".lift") ?? stage.querySelector(".composer"))?.getBoundingClientRect();
  if (!composer) return [];
  const middle = composer.left + composer.width / 2;
  const boxes = [...stage.querySelectorAll("[data-window]")].map((window) => window.getBoundingClientRect());
  const leftEdge = Math.max(...boxes.filter(({ right }) => right <= middle).map(({ right }) => right));
  const rightEdge = Math.min(...boxes.filter(({ left }) => left >= middle).map(({ left }) => left));
  const hasLane = Number.isFinite(leftEdge) && Number.isFinite(rightEdge);
  return tasks.flatMap((task, index) => {
    const box = stage.querySelector(`[data-window="${task.id}"]`)?.getBoundingClientRect();
    if (!box) return [];
    const isAbove = middle > box.left && middle < box.right;
    const x = isAbove ? middle : middle < box.left ? box.left - KNOT : box.right + KNOT;
    const spread = (index - (tasks.length - 1) / 2) * 10;
    return [{
      id: task.id, x: x - area.left, y: (isAbove ? box.bottom + KNOT : box.top + 22) - area.top, fromX: middle + spread - area.left, fromY: composer.top + 1 - area.top,
      lane: hasLane ? { left: leftEdge + LANE_EDGE + index * 4 - area.left, right: rightEdge - LANE_EDGE - (tasks.length - index) * 4 - area.left, bottom: Math.max(...boxes.map(({ bottom }) => bottom)) - area.top } : null,
      state: isOver(task) ? "over" as const : isFocus && task.question ? "queued" as const : task.status as "working" | "waiting" | "queued",
    }];
  });
}

type Props = { tasks: Task[]; said: string | null; lift: Lift | null; tandem: Tandem | null; say: (text: string | null) => void; act: Act; onOpen: (id: string) => void };
export function Live({ tasks, said, lift, tandem, say, act, onOpen }: Props) {
  const current = useMemo(() => pickCurrent(tasks), [tasks]);
  const shown = current.slice(0, SHOWN_AT_ONCE);
  const queued = current.slice(SHOWN_AT_ONCE);
  const isHome = shown.length === 0 && !tandem;
  const isFocus = tandem?.phase === "focus";
  const [minutes, setMinutes] = useState<number | null>(null);
  const left = tasks.filter(hasOpenStep).slice(-RECENT).reverse();
  const stage = useRef<HTMLElement>(null);
  const strings = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ shown, isFocus });
  useLayoutEffect(() => { latest.current = { shown, isFocus }; });

  async function give(text: string): Promise<boolean> {
    try {
      const given = await post<Given>("/api/tasks", { text, minutes });
      setMinutes(null);
      say(noteAfter(text, given));
      return given.isLift || given.added + given.later.length > 0;
    } catch (cause) {
      say((cause as Error).message);
      return false;
    }
  }
  const mic = useMic({ onHeard: async (text) => { await give(text); }, onProblem: say });
  const talk = () => void mic.start().catch(() => say("The microphone is blocked. Allow it next to the address, then try again."));

  useEffect(() => {
    if (isHome || !strings.current) return;
    return flyStrings(strings.current, () => (stage.current ? readAnchors(stage.current, latest.current.shown, latest.current.isFocus) : []));
  }, [isHome]);

  return (
    <main className={isHome ? "stage is-home" : "stage"} ref={stage}>
      {isHome && <Air kites={flying(tasks)} spots={HOME_SPOTS} />}
      {isHome ? <h1>What have you been putting off?</h1> : (
        <>
          {tandem && <TandemBand tandem={tandem} tasks={tasks} act={act} />}
          <canvas className="strings" ref={strings} aria-hidden="true" />
          <div className="board" data-count={shown.length}>{shown.map((task) => <TaskWindow key={task.id} task={task} act={act} onOpen={onOpen} isStarted={lift?.taskId === task.id} isHeld={isFocus} />)}</div>
        </>
      )}
      <div className="dock">
        {lift && <LiftCard key={lift.startedAt} lift={lift} act={act} />}
        {said && !lift && <p className="said" role="status" lang="hi" key={said}><Volume2 size={18} strokeWidth={1.5} aria-hidden="true" />{said}</p>}
        {queued.length > 0 && <p className="queue"><State status="queued" /> {queued.map(({ title }) => title).join(", ")}</p>}
        {!(isFocus && lift) && <Composer mic={mic} onTalk={talk} onGive={give} placeholder={minutes ? "Say the whole pile. Kitefall takes the boring ones." : isHome ? "Say everything you keep putting off, all at once." : "Hand over something else"} hasAutoFocus={isHome} />}
        {!tandem && <TogetherSwitch minutes={minutes} onChange={setMinutes} />}
      </div>
      {isHome && left.length > 0 && (
        <section className="left" aria-labelledby="left"><h2 id="left">Only these need you</h2>{left.map((task) => <YourStep key={task.id} task={task} hasTitle onTick={(isDone) => void act("/api/step", { id: task.id, isDone })} onStart={lift?.taskId === task.id ? undefined : () => void act("/api/lift", { order: "start", id: task.id })} />)}</section>
      )}
      {isHome && left.length === 0 && tasks.length > 0 && (
        <ul className="recent" aria-label="Last tasks">
          {tasks.slice(-RECENT).reverse().map((task) => <li key={task.id}><button type="button" onClick={() => onOpen(task.id)}><span>{task.title}</span><State status={shownStatus(task)} time={task.startedAt ? clock(timeTaken(task)) : undefined} /></button></li>)}
        </ul>
      )}
    </main>
  );
}
