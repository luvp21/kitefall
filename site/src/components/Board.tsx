"use client";
import { ArrowUp, Mic, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { NOTE } from "@/content/site";
import { jobs } from "@/content/run";
import { type Answer, type Job, type Progress, clock, isOver, viewOf } from "@/lib/replay";
import { type Anchor, flyStrings } from "@/lib/strings";
import { State, StepLine } from "./JobParts";
import { Mark } from "./Mark";
import { SPEED, useIsSeen, useReplay } from "./useReplay";
import css from "./Board.module.css";

const [KNOT, LANE_EDGE, HEADER_MIDDLE, LINES] = [5, 5, 22, 7];

function readAnchors(stage: HTMLElement, progress: Progress[]): Anchor[] {
  const area = stage.getBoundingClientRect();
  const composer = stage.querySelector("[data-composer]")?.getBoundingClientRect();
  if (!composer) return [];
  const middle = composer.left + composer.width / 2;
  const boxes = [...stage.querySelectorAll("[data-window]")].map((window) => window.getBoundingClientRect());
  const [left, right] = [Math.max(...boxes.filter((box) => box.right <= middle).map((box) => box.right)), Math.min(...boxes.filter((box) => box.left >= middle).map((box) => box.left))];
  // On narrow screens the windows are stacked, so there is no gap for strings to hang in.
  if (!Number.isFinite(left) || !Number.isFinite(right)) return [];
  const bottom = Math.max(...boxes.map((box) => box.bottom)) - area.top;
  return boxes.map((box, index) => {
    const { status } = viewOf(jobs[index], progress[index]);
    return {
      id: jobs[index].id, x: (box.right <= middle ? box.right + KNOT : box.left - KNOT) - area.left, y: box.top + HEADER_MIDDLE - area.top,
      fromX: middle + (index - (jobs.length - 1) / 2) * 10 - area.left, fromY: composer.top + 1 - area.top,
      lane: { left: left + LANE_EDGE + index * 4 - area.left, right: right - LANE_EDGE - (jobs.length - index) * 4 - area.left, bottom },
      state: isOver(status) ? "over" as const : status as "working" | "waiting",
    };
  });
}

function JobWindow({ job, progress, onAnswer }: { job: Job; progress: Progress; onAnswer: (id: string, answer: Answer) => void }) {
  const { status, steps, frame, question } = viewOf(job, progress);
  const last = steps.at(-1);
  return (
    <article className={css.window} data-window={job.id} data-status={status} aria-label={job.title}>
      <header><h3>{job.title}</h3><State status={status} time={clock(progress.time)} /></header>
      <div className={css.view}>
        {/* Saved frames swap several times a second, so they skip the image service. */}
        {frame ? <img src={frame} alt="" width={1200} height={640} /> : <ol>{steps.length === 0 && <li>Getting started</li>}{steps.slice(-LINES).map((step) => <li key={step.at + step.text}><StepLine step={step} /></li>)}</ol>}
        {question && (
          <div className={css.ask} role="group" aria-label="Kitefall needs you">
            <p>{question}</p>
            <div><button className={css.yes} type="button" onClick={() => onAnswer(job.id, "yes")}>Yes, go ahead</button><button className={css.no} type="button" onClick={() => onAnswer(job.id, "no")}>No, don’t</button></div>
          </div>
        )}
      </div>
      {(frame || isOver(status)) && <footer>{status === "done" ? <p>{job.result}</p> : status === "stopped" ? <p>You said no, so it stopped there.</p> : last ? <StepLine step={last} /> : null}</footer>}
    </article>
  );
}

/** Kitefall's own board, playing back one saved run. The form really does wait for the visitor. */
export function Board() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const isSeen = useIsSeen(stage);
  const { typed, isTyping, progress, isPaused, isFinished, give, restart, toggle } = useReplay(jobs, NOTE.length, isSeen);
  const latest = useRef(progress);
  useLayoutEffect(() => { latest.current = progress; });
  useEffect(() => { for (const job of jobs) for (const [, src] of job.frames) new Image().src = src; }, []);
  useEffect(() => {
    if (isTyping || !isSeen || !canvas.current) return;
    return flyStrings(canvas.current, () => (stage.current ? readAnchors(stage.current, latest.current) : []));
  }, [isTyping, isSeen]);

  return (
    <div className={css.board} data-phase={isTyping ? "home" : "live"} ref={stage} role="group" aria-label="Replay of a real Kitefall run">
      <div className={css.top}>
        <span className={css.brand}><Mark size={22} />Kitefall</span>
        <span className={css.controls}>
          <span className={css.label}>Real run, {SPEED}× speed</span>
          {!isFinished && <button type="button" onClick={toggle} aria-label={isPaused ? "Play" : "Pause"}>{isPaused ? <Play size={16} strokeWidth={1.75} /> : <Pause size={16} strokeWidth={1.75} />}</button>}
          <button type="button" onClick={restart} aria-label="Play again from the start"><RotateCcw size={16} strokeWidth={1.75} /></button>
        </span>
      </div>
      <canvas className={css.strings} ref={canvas} aria-hidden="true" />
      {!isTyping && <div className={css.windows}>{jobs.map((job, index) => <JobWindow key={job.id} job={job} progress={progress[index]} onAnswer={give} />)}</div>}
      <div className={css.dock}>
        <p className={css.ready} aria-hidden={!isTyping}>What have you been putting off?</p>
        <div className={css.composer} data-composer>
          <span className="sr">{NOTE}</span>
          <span className={css.said} aria-hidden="true">{isTyping ? NOTE.slice(0, typed) : "Hand over something else"}</span>
          <span className={css.bar} aria-hidden="true">
            <span><Timer size={16} strokeWidth={1.5} />Work on it together, 25 min</span>
            <span className={css.send}>{isTyping ? <ArrowUp size={18} strokeWidth={1.75} /> : <Mic size={18} strokeWidth={1.75} />}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
