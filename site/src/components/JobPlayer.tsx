"use client";
import { Pause, Play, RotateCcw } from "lucide-react";
import { ViewTransition, useEffect, useRef, useState } from "react";
import { coverTime, frameAt } from "@/content/run";
import { type Job, clock } from "@/lib/replay";
import { StepLine } from "./JobParts";
import { useIsSeen } from "./useReplay";
import css from "./JobPlayer.module.css";

const [TICK_MS, SPEED] = [100, 4];

/** One job from start to finish: scrub it, or pick any step to jump there. */
export function JobPlayer({ job }: { job: Job }) {
  const area = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const isSeen = useIsSeen(area);
  // Opens on the job's cover, so the picture carries over from the page before.
  const [time, setTime] = useState(() => coverTime(job));
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const isAtEnd = time >= job.seconds;
  const startsOver = isAtEnd || !hasStarted;
  const frame = frameAt(job, time);
  const current = job.steps.findLastIndex(({ at }) => at <= time);

  useEffect(() => { for (const [, src] of job.frames) new Image().src = src; }, [job]);
  useEffect(() => {
    if (!isPlaying || !isSeen) return;
    const timer = setInterval(() => setTime((now) => Math.min(job.seconds, now + (TICK_MS / 1000) * SPEED)), TICK_MS);
    return () => clearInterval(timer);
  }, [isPlaying, isSeen, job.seconds]);
  useEffect(() => { if (isAtEnd) setIsPlaying(false); }, [isAtEnd]);
  useEffect(() => {
    const [box, line] = [list.current, list.current?.children[current] as HTMLElement | undefined];
    if (box && line) box.scrollTo({ top: line.offsetTop - box.clientHeight / 2 });
  }, [current]);

  function toggle() {
    if (startsOver) setTime(0);
    setHasStarted(true);
    setIsPlaying(startsOver || !isPlaying);
  }
  function jump(to: number) {
    setHasStarted(true);
    setIsPlaying(false);
    setTime(to);
  }
  const Icon = isAtEnd && hasStarted ? RotateCcw : isPlaying ? Pause : Play;
  return (
    <div className={css.player} ref={area}>
      <figure>
        <ViewTransition name={`job-${job.id}`} share="morph" default="none"><img src={frame} alt={`The job’s Chrome window at ${clock(time)}`} width={1200} height={640} /></ViewTransition>
        <figcaption className={css.controls}>
          <button type="button" onClick={toggle}><Icon size={18} strokeWidth={1.75} aria-hidden="true" />{isAtEnd && hasStarted ? "Again" : isPlaying ? "Pause" : "Play"}</button>
          <input type="range" min={0} max={job.seconds} step={0.5} value={time} style={{ "--part": `${(time / job.seconds) * 100}%` } as React.CSSProperties} onChange={({ target }) => jump(Number(target.value))} aria-label="Time in the job" aria-valuetext={`${clock(time)} of ${clock(job.seconds)}`} />
          <span className="num">{clock(time)} / {clock(job.seconds)}</span>
        </figcaption>
      </figure>
      <ol className={css.steps} ref={list} aria-label="Steps">
        {job.steps.map((step, index) => <li key={index}><button type="button" aria-current={index === current ? "step" : undefined} onClick={() => jump(step.at)}><StepLine step={step} /><time>{clock(step.at)}</time></button></li>)}
      </ol>
    </div>
  );
}
