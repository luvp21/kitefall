import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { Flying } from "../../../agent/src/sky";
import { Kite, sizeOf } from "../shared/Kite";

export type Spot = { x: number; y: number };
/** Where each kite was last seen, so that it falls from there once it is cut. */
export const lastSeen = new Map<string, { x: number; y: number; size: number }>();

function Hanging({ kite, spot, index, children }: { kite: Flying; spot: Spot; index: number; children?: ReactNode }) {
  const cloth = useRef<HTMLSpanElement>(null);
  const size = sizeOf(kite.hungDays);
  useLayoutEffect(() => {
    const box = cloth.current?.getBoundingClientRect();
    if (box?.width) lastSeen.set(kite.id, { x: box.left + box.width / 2, y: box.top, size });
  });
  return (
    <div className="hanging" style={{ left: `${spot.x}%`, top: `${spot.y}%`, animationDelay: `${index * 80}ms` }}>
      <span className="cloth" ref={cloth} style={{ animationDelay: `${index * -1300}ms` }}><Kite id={kite.id} tone={kite.isYours ? "yours" : "ours"} size={size} /></span>
      {children}
    </div>
  );
}

/** Everything still hanging over the user, each on its own string down to their hand. */
export function Air({ kites, spots, label }: { kites: readonly Flying[]; spots: readonly Spot[]; label?: (kite: Flying) => ReactNode }) {
  const shown = kites.slice(0, spots.length);
  return (
    <div className="air" aria-hidden={label ? undefined : true}>
      <svg className="lines-down" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {shown.map(({ id }, index) => { const { x, y } = spots[index]; return <path key={id} d={`M${x} ${y + 6}Q${(x + 50) / 2 + (x < 50 ? -4 : 4)} ${(y + 112) / 2} 50 104`} vectorEffect="non-scaling-stroke" />; })}
      </svg>
      {shown.map((kite, index) => <Hanging key={kite.id} kite={kite} spot={spots[index]} index={index}>{label?.(kite)}</Hanging>)}
    </div>
  );
}
