import { type CSSProperties, useEffect } from "react";
import type { Cut, Kite as CutKite } from "../../../agent/src/sky";
import { Kite, type Tone, sizeOf } from "../shared/Kite";
import { longTime, putOff } from "../shared/format";
import { lastSeen } from "./lastSeen";

const LASTS_MS = 4800;
const MOST_AT_ONCE = 6;
const BIGGER = 1.5;
export const toneOf = ({ isComeback, isYours }: CutKite): Tone => (isComeback ? "gold" : isYours ? "yours" : "ours");

/** How long it hung next to how little it took, which is the part worth remembering next time. */
function factOf({ title, hungDays, yourMinutes, tookMs, isYours }: CutKite): string {
  const hung = hungDays > 0 ? `“${title}” hung over you for ${putOff(hungDays)}.` : `“${title}” is off your mind.`;
  if (yourMinutes !== null) return `${hung} Your part was about ${yourMinutes} min.`;
  return !isYours && tookMs > 0 ? `${hung} Kitefall did it in ${longTime(tookMs)}.` : hung;
}

function Falling({ kite, index, count, isSmall }: { kite: CutKite; index: number; count: number; isSmall: boolean }) {
  const from = lastSeen.get(kite.id);
  const size = Math.round(sizeOf(kite.hungDays) * (isSmall ? 1 : BIGGER));
  const x = from ? from.x : innerWidth * ((index + 1) / (count + 1));
  const drift = (index % 2 ? 1 : -1) * (60 + ((index * 47) % 90));
  return (
    <div className="falling" style={{ left: x - size / 2, top: from?.y ?? innerHeight * 0.08, animationDelay: `${index * 160}ms`, "--drift": `${drift}px`, "--start": from ? from.size / size : 1 } as CSSProperties}>
      <span style={{ animationDelay: `${index * 160}ms` }}><Kite id={kite.id} tone={toneOf(kite)} size={size} /></span>
    </div>
  );
}

/** The string is cut and the kite comes down. Nothing has to be pressed, and nothing under it is blocked. */
export function CutScene({ cut, onOver }: { cut: Cut; onOver: () => void }) {
  useEffect(() => { const timer = setTimeout(onOver, LASTS_MS); return () => clearTimeout(timer); }, [cut, onOver]);
  const { kites, reached } = cut;
  const shown = kites.slice(0, MOST_AT_ONCE);
  const isComeback = kites.some((kite) => kite.isComeback);
  // What Kitefall finished alone gets a few words at the side, so its result stays in view.
  const isSmall = !reached && !isComeback && !kites.some(({ isYours }) => isYours);
  return (
    <div className="cut-scene" data-small={isSmall} role="status">
      {shown.map((kite, index) => <Falling key={kite.id} kite={kite} index={index} count={shown.length} isSmall={isSmall} />)}
      <div className="shout">
        <strong>Cut loose!</strong>
        <p>{kites.length === 1 ? factOf(kites[0]) : `${kites.length} kites cut: ${kites.map(({ title }) => title).join(", ")}.`}</p>
        {isComeback && <p>The first one back is always gold.</p>}
        {reached && <p className="reached">That’s {reached.goal} this week.{reached.treat && ` Now your treat: ${reached.treat}.`}</p>}
      </div>
    </div>
  );
}
