import { type RefObject, useEffect, useRef, useState } from "react";
import { useIsSeen } from "./useReplay";

export type FilmControl = { film: RefObject<HTMLVideoElement | null>; isPaused: boolean; toggle: () => void };

/** Plays a film while enough of `area` can be seen. It stays still for people who asked for less motion, until they press play. `name` is which film it is, so a new one starts too. */
export function useFilm(area: RefObject<HTMLElement | null>, name: string): FilmControl {
  const film = useRef<HTMLVideoElement>(null);
  const isSeen = useIsSeen(area, 0.4);
  const [isPaused, setIsPaused] = useState(false);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) setIsPaused(true); }, []);
  useEffect(() => {
    // A film that is swapped for another one is stopped by the browser, which is no reason to pause the next.
    if (isSeen && !isPaused) void film.current?.play().catch((cause: Error) => { if (cause.name === "NotAllowedError") setIsPaused(true); });
    else film.current?.pause();
  }, [isSeen, isPaused, name]);
  return { film, isPaused, toggle: () => setIsPaused(!isPaused) };
}
