import type { ReactNode } from "react";
import type { Flying } from "../../../agent/src/sky";
import { Kite, sizeOf } from "../shared/Kite";
import { useLastSeen } from "./lastSeen";

export type Spot = { x: number; y: number };
/** As tall as .up in sky.css, so a string can start in the middle of its kite. */
const AIR_HEIGHT = 580;
const middleOf = ({ y }: Spot, { hungDays }: Flying) => y + (sizeOf(hungDays) / 2 / AIR_HEIGHT) * 100;

function Hanging({ kite, spot, index, children }: { kite: Flying; spot: Spot; index: number; children: ReactNode }) {
  const size = sizeOf(kite.hungDays);
  const cloth = useLastSeen(kite.id, size);
  return (
    <div className="hanging" style={{ left: `${spot.x}%`, top: `${spot.y}%`, animationDelay: `${index * 60}ms` }}>
      <span className="cloth" ref={cloth} style={{ animationDelay: `${index * -1300}ms` }}><Kite id={kite.id} tone={kite.isYours ? "yours" : "ours"} size={size} /></span>
      {children}
    </div>
  );
}

/** Everything still hanging over the user, each on its own string down to their hand. */
export function Air({ kites, spots, label }: { kites: readonly Flying[]; spots: readonly Spot[]; label: (kite: Flying) => ReactNode }) {
  const shown = kites.slice(0, spots.length);
  return (
    <div className="air">
      <svg className="lines-down" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {shown.map((kite, index) => { const { x } = spots[index]; const y = middleOf(spots[index], kite); return <path key={kite.id} d={`M${x} ${y}Q${(x + 50) / 2 + (x < 50 ? -4 : 4)} ${(y + 112) / 2} 50 104`} vectorEffect="non-scaling-stroke" />; })}
      </svg>
      {shown.map((kite, index) => <Hanging key={kite.id} kite={kite} spot={spots[index]} index={index}>{label(kite)}</Hanging>)}
    </div>
  );
}
