import { Volume2 } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAttached } from "../shared/useAttached";
import { Composer } from "../shared/Composer";
import { State } from "../shared/parts";
import { noteAfter, post } from "../shared/agent";
import { type Given, type Later, type Lift, type Tandem, type Task, isLeftToUser, isOver } from "../shared/types";
import { useMic } from "../shared/useMic";
import type { Arrival } from "../../../agent/src/arrival";
import type { Act } from "./App";
import { Arrived, idsIn } from "./Arrived";
import { Home } from "./Home";
import { LiftCard } from "./LiftCard";
import { TandemBand, TogetherSwitch } from "./TandemBand";
import { TaskWindow } from "./TaskWindow";
import { type Anchor, flyStrings } from "./strings";

const SHOWN_AT_ONCE = 4;
const STAYS_FOR_MS = 30 * 60_000;
const KNOT = 6;
const LANE_EDGE = 5;

/** Everything still going, plus the rest of the last message, until it is old news. What came in with the laptop is told on the line once it is over. */
function pickCurrent(all: Task[], arrived: ReadonlySet<string>): Task[] {
  const tasks = all.filter((task) => !isLeftToUser(task) && !(arrived.has(task.id) && isOver(task)));
  const lastNote = tasks.at(-1)?.note.id;
  const isRecent = tasks.some((task) => task.note.id === lastNote && (!isOver(task) || Date.now() - (task.endedAt ?? 0) < STAYS_FOR_MS));
  const current = tasks.filter((task) => !isOver(task) || (isRecent && task.note.id === lastNote && arrived.size === 0));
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

type Props = { tasks: Task[]; later: Later[]; arrival: Arrival | null; phone: string | null; said: string | null; lift: Lift | null; tandem: Tandem | null; say: (text: string | null) => void; act: Act; onOpen: (id: string) => void; onAll: () => void };
export function Live({ tasks, later, arrival, phone, said, lift, tandem, say, act, onOpen, onAll }: Props) {
  const current = useMemo(() => pickCurrent(tasks, idsIn(arrival)), [tasks, arrival]);
  const shown = current.slice(0, SHOWN_AT_ONCE);
  const queued = current.slice(SHOWN_AT_ONCE);
  // Reminders and rules leave nothing on the line, so there may be nothing to show for what came in.
  const hasArrived = arrival !== null && !tandem && arrival.sent.some(({ isSorted, taskIds }) => !isSorted || taskIds.some((id) => tasks.some((task) => task.id === id)));
  const isHome = shown.length === 0 && !tandem && !hasArrived;
  const isFocus = tandem?.phase === "focus";
  const [minutes, setMinutes] = useState<number | null>(null);
  const [text, setText] = useState("");
  const stage = useRef<HTMLElement>(null);
  const strings = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ shown, isFocus });
  useLayoutEffect(() => { latest.current = { shown, isFocus }; });

  const attached = useAttached(say);

  async function give(text: string): Promise<boolean> {
    try {
      const given = await post<Given>("/api/tasks", { text, minutes, files: attached.files.flatMap(({ path }) => path ?? []) });
      setMinutes(null);
      if (given.added + given.later.length + given.passedOn.length > 0) attached.clear();
      say(noteAfter(text, given));
      return given.isLift || given.added + given.later.length + given.passedOn.length > 0;
    } catch (cause) {
      say((cause as Error).message);
      return false;
    }
  }
  const mic = useMic({ onHeard: async (text) => { await give(text); }, onProblem: say });
  const talk = () => void mic.start().catch(() => say("The microphone is blocked. Allow it next to the address, then try again."));

  useEffect(() => {
    if (isHome || hasArrived || !strings.current) return;
    return flyStrings(strings.current, () => (stage.current ? readAnchors(stage.current, latest.current.shown, latest.current.isFocus) : []));
  }, [isHome, hasArrived]);

  const dock = (
    <div className="dock">
      {lift && <LiftCard key={lift.startedAt} lift={lift} act={act} />}
      {said && !lift && <p className="said" role="status" lang={/\p{Script=Devanagari}/u.test(said) ? "hi" : undefined} key={said}><Volume2 size={18} strokeWidth={1.5} aria-hidden="true" />{said}</p>}
      {queued.length > 0 && <p className="queue"><State status="queued" /> {queued.map(({ title }) => title).join(", ")}</p>}
      {!(isFocus && lift) && <Composer mic={mic} attached={attached} text={text} setText={setText} onTalk={talk} onGive={give} placeholder={minutes ? "Say the whole pile. Kitefall takes the boring ones" : isHome ? "Write it like a note to yourself" : "Hand over something else"} hasAutoFocus={isHome} tools={tandem || lift || hasArrived ? undefined : <TogetherSwitch minutes={minutes} onChange={setMinutes} />} />}
    </div>
  );
  if (isHome) {
    return (
      <main className="stage is-home" ref={stage}>
        <Home tasks={tasks} later={later} startedId={lift?.taskId} act={act} onOpen={onOpen} onAll={onAll} onStarter={(example) => { setText(example); stage.current?.querySelector("textarea")?.focus(); }} phone={phone}>{dock}</Home>
      </main>
    );
  }
  return (
    <main className="stage" ref={stage}>
      {tandem && <TandemBand tandem={tandem} tasks={tasks} act={act} />}
      {hasArrived && arrival && <Arrived key={arrival.at} arrival={arrival} tasks={tasks} act={act} onOpen={onOpen} />}
      {!hasArrived && <canvas className="strings" ref={strings} aria-hidden="true" />}
      <div className="board" data-count={shown.length} data-near={hasArrived}>{shown.map((task) => <TaskWindow key={task.id} task={task} act={act} onOpen={onOpen} isStarted={lift?.taskId === task.id} isHeld={isFocus} waitsFor={tasks.find((other) => task.after.includes(other.id) && !isOver(other))?.title} />)}</div>
      {dock}
    </main>
  );
}
