import type { Ref } from "react";
import type { Kite as CutKite } from "../../../agent/src/sky";
import { letGo, untilNewYear } from "../../../agent/src/year";
import { Kite, sizeOf } from "../shared/Kite";
import { MarkCloth } from "../shared/Mark";
import { toneOf } from "./CutScene";

export const SIDE = 1080;
const MOST = 44;
const PER_ROW = 9;
const FLOOR = 1010;
const ROW = 74;
const BIGGER = 1.35;
const [LINE, YEAR_AT] = [168, 900];
const ENDS = 14;

/** Where one of them came to rest. It is worked out from its name, so the same job always lies in the same place. */
function restOf({ id }: CutKite, index: number) {
  const seed = [...id].reduce((sum, letter) => (sum * 33 + letter.charCodeAt(0)) >>> 0, 11);
  const row = Math.floor(index / PER_ROW);
  const step = SIDE / PER_ROW;
  return { x: (((index % PER_ROW) * 4) % PER_ROW + 0.5) * step + ((seed % 41) - 20) + (row % 2) * (step / 2), y: FLOOR - row * ROW + (seed % 17), turn: 70 + (seed % 140) };
}

/** Everything that was cut, in one picture: a level line, and a pile of paper on the floor. Every kite is a real job, and the longer it hung the bigger it is. */
export function Poster({ kites, facts, picture }: { kites: readonly CutKite[]; facts: readonly string[]; picture?: Ref<SVGSVGElement> }) {
  const shown = kites.slice(0, MOST);
  const year = untilNewYear()?.next;
  const things = kites.length === 1 ? "thing" : "things";
  return (
    <svg ref={picture} className="poster" viewBox={`0 0 ${SIDE} ${SIDE}`} role="img" aria-label={`${kites.length} ${things} I ${letGo()}. ${facts.join(". ")}`} fontFamily="'Anek Latin Variable', sans-serif">
      <rect width={SIDE} height={SIDE} fill="var(--page)" />
      <g transform="translate(64 56) scale(1.7)" color="var(--ink)"><MarkCloth /></g>
      <text x="116" y="88" fontSize="34" fontWeight="500" fill="var(--ink)">Kitefall</text>
      <path d={`M0 ${LINE}H${SIDE}`} stroke="var(--thread)" strokeWidth="3" />
      {Array.from({ length: Math.min(ENDS, kites.length) }, (_, index) => <path key={index} d={`M${((index + 0.5) * (YEAR_AT - 40)) / Math.min(ENDS, kites.length)} ${LINE}q${index % 2 ? 3 : -3} 14 ${index % 2 ? 8 : -8} 26`} fill="none" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" />)}
      {year && <><path d={`M${YEAR_AT} ${LINE - 40}V${LINE + 130}`} stroke="var(--ink-3)" strokeWidth="2" strokeDasharray="7 8" /><text x={YEAR_AT + 22} y={LINE + 48} fontSize="34" fontWeight="500" fill="var(--ink-2)">{year}</text></>}
      <text x="56" y="484" fontSize="300" fontWeight="500" letterSpacing="-14" fill="var(--ink)">{kites.length}</text>
      <text x="64" y="560" fontSize="56" fontWeight="500" letterSpacing="-1" fill="var(--ink)">{things} I {letGo()}</text>
      {facts.map((fact, index) => <text key={fact} x="64" y={620 + index * 44} fontSize="32" fill="var(--ink-2)">{fact}</text>)}
      {shown.map((kite, index) => {
        const size = Math.round(sizeOf(kite.hungDays) * BIGGER);
        const { x, y, turn } = restOf(kite, index);
        return <g key={kite.id} transform={`translate(${x} ${y}) rotate(${turn}) translate(${-size / 2} ${-size * 0.6})`}><Kite id={kite.id} tone={toneOf(kite)} size={size} /></g>;
      })}
    </svg>
  );
}
