import { Check, Hand, LoaderCircle, Minus } from "lucide-react";
import { clock } from "./format";
import type { Row, Rows } from "./types";

const RECENT = 6;
const SIGNS: Record<Row["state"], typeof Check> = { in: Check, yours: Check, doing: LoaderCircle, left: Hand, todo: Minus };

/** A list that is typed into a page: one mark for every row, and the latest ones by name. Orange marks are left for the user. */
export function RowsView({ rows: { rows, yoursMs }, tookMs, isBrief = false, isStrip = false }: { rows: Rows; /** Set once it is over. */ tookMs?: number; isBrief?: boolean; /** Only the count and the marks, to lie over the live picture. */ isStrip?: boolean }) {
  const wentIn = rows.filter(({ state }) => state === "in").length;
  const total = rows.length - rows.filter(({ state }) => state === "yours").length;
  const isOver = tookMs !== undefined;
  const reached = rows.findLastIndex(({ state }) => state !== "todo" && state !== "yours");
  const shown = isOver ? rows.filter(({ state }) => state === "left") : rows.slice(0, reached + 1).filter(({ state }) => state !== "yours").slice(-RECENT);
  return (
    <div className="rows" data-brief={isBrief} data-strip={isStrip}>
      <p className="tally"><b className="num">{wentIn}</b><span className="num">of {total} rows typed</span></p>
      <span className="marks" aria-hidden="true">{rows.map(({ state }, index) => <i key={index} data-state={state} />)}</span>
      {isOver && wentIn > 1 && yoursMs > 0 && <p className="pace num">Your one row took {clock(yoursMs)}. These {wentIn} took {clock(tookMs)}.</p>}
      {!isStrip && !(isBrief && isOver) && shown.length > 0 && (
        <ul>
          {shown.map(({ label, state, why }, index) => {
            const Sign = SIGNS[state];
            return <li key={`${index}-${label}`} data-state={state}><Sign size={16} strokeWidth={1.75} className={state === "doing" ? "spin" : undefined} aria-hidden="true" /><span>{label}{why && <small>{why}</small>}</span></li>;
          })}
        </ul>
      )}
    </div>
  );
}
