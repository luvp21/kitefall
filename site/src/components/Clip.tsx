"use client";
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Clip as Film } from "@/content/films";
import css from "./Clip.module.css";

/** Only one film plays at a time. */
function pauseOthers(own: HTMLVideoElement) {
  for (const other of document.querySelectorAll("video")) if (other !== own) other.pause();
}

/** A film that waits for you. The first press starts it, and from then on it has the browser’s own controls, full screen too. */
export function Clip({ id, say, did }: Film) {
  const film = useRef<HTMLVideoElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const open = () => { setIsOpen(true); void film.current?.play().catch(() => undefined); film.current?.focus(); };
  return (
    <figure className={css.clip}>
      <div className={css.film}>
        <video ref={film} src={`/films/${id}.mp4`} poster={`/films/${id}.webp`} muted playsInline preload="none" controls={isOpen} tabIndex={isOpen ? 0 : -1} aria-label={did} onPlay={({ currentTarget }) => pauseOthers(currentTarget)} />
        {!isOpen && <button type="button" onClick={open} aria-label={`Play “${say}”`}><i><Play size={18} strokeWidth={1.75} /></i></button>}
      </div>
      <figcaption><h3>“{say}”</h3><p>{did}</p></figcaption>
    </figure>
  );
}
