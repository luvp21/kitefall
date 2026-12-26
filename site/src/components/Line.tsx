"use client";
import { type CSSProperties, useState } from "react";
import { KITES } from "@/content/home";
import { type Load, sagInPixels } from "@/lib/sag";
import { Kite } from "./Kite";
import css from "./Line.module.css";

/** Where the thread is tied, and how low it may hang. The heights in Line.module.css go with these. */
const [TIE, LOWEST] = [16, 72];
const FULL: Load[] = KITES.map(({ at, weight }) => ({ at, weight }));

function tellOf(cut: number): string {
  if (cut === 0) return "Go on, cut one";
  return cut === KITES.length ? "Nothing left hanging" : `${KITES.length - cut} still hanging`;
}

/** The app's own line, to try. What is put off hangs from one thread and pulls it down. Press a kite and it falls, and the line rises. */
export function Line({ year }: { year: number }) {
  const [cut, setCut] = useState<readonly string[]>([]);
  const depths = sagInPixels(FULL.map((load, index) => (cut.includes(KITES[index].name) ? { ...load, weight: 0 } : load)), FULL, LOWEST);
  const thread = `M0 ${TIE}${KITES.map(({ at }, index) => `L${at} ${TIE + depths[index]}`).join("")}L100 ${TIE}`;
  return (
    <section className={css.line} aria-label="Things people put off, hanging on a line">
      <svg className={css.thread} viewBox={`0 0 100 ${TIE + LOWEST}`} preserveAspectRatio="none" aria-hidden="true"><path d={thread} style={{ d: `path("${thread}")` } as CSSProperties} vectorEffect="non-scaling-stroke" /></svg>
      <span className={css.year} aria-hidden="true">{year}</span>
      <ul>
        {KITES.map(({ name, putOff, pattern, size, at }, index) => {
          const isCut = cut.includes(name);
          return (
            <li key={name} data-cut={isCut} style={{ "--x": at, "--y": `${TIE + depths[index]}px`, "--cloth": `${Math.round(size * 1.2) + 12}px`, "--turn": index % 2 ? -1 : 1 } as CSSProperties}>
              <i className={css.tie} aria-hidden="true" />
              <button type="button" disabled={isCut} onClick={() => setCut([...cut, name])} aria-label={`Cut “${name}” loose`}>
                <span className={css.cloth} style={{ animationDelay: isCut ? "0s" : `${index * -900}ms` }}><Kite pattern={pattern} size={size} /></span>
                <span className={css.label}><b>{name}</b>{isCut ? "Cut loose" : <><i>Put off </i>{putOff}</>}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className={css.tell}><span role="status">{tellOf(cut.length)}</span>{cut.length === KITES.length && <button type="button" onClick={() => setCut([])}>Hang them up again</button>}</p>
    </section>
  );
}
