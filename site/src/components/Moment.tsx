"use client";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MOMENT } from "@/content/moment";
import { useIsSeen } from "./useReplay";
import css from "./Moment.module.css";

/** The laptop being opened, filmed from a real run. It plays while it can be seen, and each moment can be picked. */
export function Moment() {
  const area = useRef<HTMLElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const isSeen = useIsSeen(area, 0.4);
  const [isPaused, setIsPaused] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) setIsPaused(true); }, []);
  useEffect(() => {
    if (isSeen && !isPaused) void film.current?.play().catch(() => setIsPaused(true));
    else film.current?.pause();
  }, [isSeen, isPaused]);
  const active = MOMENT.steps.findLastIndex(({ at }) => now >= at - 0.05);
  const go = (at: number) => { if (film.current) film.current.currentTime = at; setNow(at); };
  return (
    <figure className={css.moment} ref={area}>
      <div className={css.film}>
        <video ref={film} src={MOMENT.src} poster={MOMENT.poster} width={1440} height={860} muted loop playsInline preload="none" onTimeUpdate={({ currentTarget }) => setNow(currentTarget.currentTime)} aria-label={MOMENT.about} />
        <button type="button" onClick={() => setIsPaused(!isPaused)} aria-label={isPaused ? "Play" : "Pause"}>{isPaused ? <Play size={18} strokeWidth={1.75} /> : <Pause size={18} strokeWidth={1.75} />}</button>
      </div>
      <ol>{MOMENT.steps.map(({ at, title, text }, index) => <li key={title}><button type="button" aria-current={index === active ? "step" : undefined} onClick={() => go(at)}><b>{title}</b>{text}</button></li>)}</ol>
      <figcaption className="note">{MOMENT.note}</figcaption>
    </figure>
  );
}
