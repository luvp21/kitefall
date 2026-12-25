"use client";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";
import { type Answer, type Job, type Progress, START, advance, answer, isOver, statusOf } from "@/lib/replay";

export const SPEED = 5;
const TICK_MS = 100;
const LETTERS_PER_TICK = 8;
/** Where the board starts for people who prefer less motion: every window already has something in it. */
const STILL_AT = 46;

const begin = (jobs: Job[]): Progress[] => jobs.map(() => START);

export function useIsSeen(area: RefObject<HTMLElement | null>, threshold = 0.15) {
  const [isSeen, setIsSeen] = useState(false);
  useEffect(() => {
    if (!area.current) return;
    const watcher = new IntersectionObserver(([entry]) => setIsSeen(entry.isIntersecting), { threshold });
    watcher.observe(area.current);
    return () => watcher.disconnect();
  }, [area, threshold]);
  return isSeen;
}

/** Types the note, then runs every job at once. It moves only while it can be seen. */
export function useReplay(jobs: Job[], noteLength: number, isSeen: boolean) {
  const [typed, setTyped] = useState(0);
  const [progress, setProgress] = useState(() => begin(jobs));
  const [isPaused, setIsPaused] = useState(false);
  const isTyping = typed < noteLength;
  const isFinished = jobs.every((job, index) => isOver(statusOf(job, progress[index])));
  const isRunning = isSeen && !isPaused && !isFinished;

  useEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setTyped(noteLength);
    setProgress(jobs.map((job) => advance(job, START, STILL_AT)));
    setIsPaused(true);
  }, [jobs, noteLength]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => {
      if (isTyping) setTyped((length) => Math.min(noteLength, length + LETTERS_PER_TICK));
      else setProgress((all) => {
        const next = all.map((one, index) => advance(jobs[index], one, (TICK_MS / 1000) * SPEED));
        return next.some((one, index) => one !== all[index]) ? next : all;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isRunning, isTyping, jobs, noteLength]);

  const give = useCallback((id: string, given: Answer) => setProgress((all) => all.map((one, index) => (jobs[index].id === id ? answer(jobs[index], one, given) : one))), [jobs]);
  const restart = useCallback(() => { setTyped(0); setProgress(begin(jobs)); setIsPaused(false); }, [jobs]);
  const toggle = useCallback(() => setIsPaused((was) => !was), []);
  return useMemo(() => ({ typed, isTyping, progress, isPaused, isFinished, give, restart, toggle }), [typed, isTyping, progress, isPaused, isFinished, give, restart, toggle]);
}
