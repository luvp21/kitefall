"use client";
import { useRef, useState } from "react";
import { FILMS, FILMS_NOTE } from "@/content/films";
import { PlayButton } from "./PlayButton";
import { useFilm } from "./useFilm";
import css from "./Films.module.css";

const UPRIGHT = "(max-width: 44rem)";

/** One chore at a time, from the message to the end. The next one starts when a film is over. */
export function Films() {
  const area = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [part, setPart] = useState(0);
  const [isRolling, setIsRolling] = useState(false);
  const { id, about, does, stops } = FILMS[index];
  const { film, isPaused, toggle } = useFilm(area, id);
  const show = (next: number) => { if (next === index) return; setIndex(next); setPart(0); setIsRolling(false); };
  return (
    <figure className={css.films}>
      {FILMS.length > 1 && <ul>{FILMS.map(({ id: other, say }, at) => (
        <li key={other}><button type="button" aria-pressed={at === index} onClick={() => show(at)}>“{say}”<i style={{ transform: `scaleX(${at === index ? part : 0})` }} /></button></li>
      ))}</ul>}
      <div className={css.stage} ref={area}><div className={css.film}>
        <picture key={`${id}-still`}><source media={UPRIGHT} srcSet={`/films/${id}-tall.webp`} /><img src={`/films/${id}.webp`} alt="" loading="lazy" /></picture>
        <video key={id} ref={film} data-rolling={isRolling || undefined} muted playsInline loop={FILMS.length === 1} preload="none" aria-label={about}
          onPlaying={() => setIsRolling(true)} onTimeUpdate={({ currentTarget: { currentTime, duration } }) => setPart(duration ? currentTime / duration : 0)} onEnded={() => show((index + 1) % FILMS.length)}>
          <source media={UPRIGHT} src={`/films/${id}-tall.mp4`} type="video/mp4" /><source src={`/films/${id}.mp4`} type="video/mp4" />
        </video>
      </div><PlayButton isPaused={isPaused} onPress={toggle} /></div>
      <div className={css.said}><p><b>What it does</b>{does}</p><p><b>Where it stops</b>{stops}</p></div>
      <figcaption className="note">{FILMS_NOTE}</figcaption>
    </figure>
  );
}
