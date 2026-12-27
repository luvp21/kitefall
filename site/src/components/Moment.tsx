"use client";
import { useRef, useState } from "react";
import { MOMENT } from "@/content/moment";
import { PlayButton } from "./PlayButton";
import { useFilm } from "./useFilm";
import css from "./Moment.module.css";

/** The laptop being opened, filmed from a real run. It plays while it can be seen, and each moment can be picked. */
export function Moment() {
  const area = useRef<HTMLElement>(null);
  const { film, isPaused, toggle } = useFilm(area, MOMENT.src);
  const [now, setNow] = useState(0);
  const active = MOMENT.steps.findLastIndex(({ at }) => now >= at - 0.05);
  const go = (at: number) => { if (film.current) film.current.currentTime = at; setNow(at); };
  return (
    <figure className={css.moment} ref={area}>
      <div className={css.film}>
        <video ref={film} src={MOMENT.src} poster={MOMENT.poster} width={1440} height={860} muted loop playsInline preload="none" onTimeUpdate={({ currentTarget }) => setNow(currentTarget.currentTime)} aria-label={MOMENT.about} />
        <PlayButton isPaused={isPaused} onPress={toggle} />
      </div>
      <ol>{MOMENT.steps.map(({ at, title, text }, index) => <li key={title}><button type="button" aria-current={index === active ? "step" : undefined} onClick={() => go(at)}><b>{title}</b>{text}</button></li>)}</ol>
      <figcaption className="note">{MOMENT.note}</figcaption>
    </figure>
  );
}
