import { type CSSProperties, type ReactNode, useRef } from "react";
import type { HungState } from "../../../agent/src/arrival";
import { Kite, type Tone, smallSizeOf } from "../shared/Kite";
import { sagInPixels, weightOf } from "../shared/sag";
import { useLastSeen } from "./lastSeen";

/** One thing on the line. `slip` is what the user wrote, which hangs there as a piece of paper until its job is known. */
export type OnLine = { key: string; id: string; title: string; about: ReactNode; state: HungState; tone: Tone; days: number; slip?: { text: string; when: string }; actions?: ReactNode; onOpen?: () => void };

const MOST = 6;
/** Where the thread is tied, and how low it may hang. The heights in line.css go with these. */
const TIE = 24;
const LOWEST = 56;
const WIDEST = 24;
const [END, END_AT_YEAR] = [100, 86];
const BIGGER = 16;
const BIGGEST_LOW = 52;
const UNDER = 10;

function Hanging({ item, x, y, index, isLow }: { item: OnLine; x: number; y: number; index: number; isLow: boolean }) {
  const { id, title, about, state, tone, days, slip, actions, onOpen } = item;
  const size = Math.min(smallSizeOf(days) + BIGGER, isLow ? BIGGEST_LOW : Infinity);
  const cloth = useLastSeen(id, size);
  // What was cut before the page opened doesn't fall again.
  const wasUp = useRef(state !== "cut");
  const isCut = state === "cut";
  return (
    <li data-state={state} style={{ "--x": x, "--y": `${y}px`, "--cloth": `${Math.round(size * 1.2) + UNDER}px`, "--turn": index % 2 ? -1 : 1, animationDelay: `${index * 60}ms` } as CSSProperties}>
      <span className="tie" aria-hidden="true" />
      {slip && <blockquote className="slip" aria-hidden={state !== "new"}><p>{slip.text}</p><footer className="num">{slip.when}</footer></blockquote>}
      {(!isCut || wasUp.current) && <span className="cloth" ref={cloth} style={{ animationDelay: isCut ? undefined : `${index * -900}ms` }}><Kite id={id} tone={tone} size={size} /></span>}
      <div className="label">
        {onOpen ? <button type="button" onClick={onOpen} title={title}>{title}</button> : <b>{title}</b>}
        <p>{about}</p>
        {actions}
      </div>
    </li>
  );
}

/** Everything that hangs over the user, on one thread. It sags under them, and rises with every one that is cut. What is past the mark belongs to the next year. */
export function Line({ items, year, label, isLow = false }: { items: readonly OnLine[]; year: number | null; label: string; isLow?: boolean }) {
  const shown = items.slice(0, MOST);
  const end = year ? END_AT_YEAR : END;
  const span = Math.min(WIDEST, end / Math.max(shown.length, 1));
  const first = (end - span * shown.length) / 2;
  const places = shown.map((_, index) => first + (index + 0.5) * span);
  const full = shown.map(({ days }, index) => ({ at: places[index], weight: weightOf(days) }));
  const depths = sagInPixels(full.map((load, index) => (shown[index].state === "cut" ? { ...load, weight: 0 } : load)), full, LOWEST);
  const thread = `M0 ${TIE}${places.map((x, index) => `L${x} ${TIE + depths[index]}`).join("")}L100 ${TIE}`;
  return (
    <section className="line" data-low={isLow} data-count={shown.length} aria-label={label} style={{ "--span": span } as CSSProperties}>
      <svg viewBox={`0 0 100 ${TIE + LOWEST}`} preserveAspectRatio="none" aria-hidden="true"><path d={thread} style={{ d: `path("${thread}")` } as CSSProperties} vectorEffect="non-scaling-stroke" /></svg>
      {year && <span className="year num" aria-hidden="true">{year}</span>}
      <ol>{shown.map((item, index) => <Hanging key={item.key} item={item} x={places[index]} y={TIE + depths[index]} index={index} isLow={isLow} />)}</ol>
      {items.length > shown.length && <p className="more">and {items.length - shown.length} more</p>}
    </section>
  );
}
