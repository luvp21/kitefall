import { Mic, X } from "lucide-react";
import { useNow } from "../shared/agent";
import { clock } from "../shared/format";
import type { Lift } from "../shared/types";
import type { Act } from "./App";

/** What usually stands between someone and starting. Each one can be said out loud too. */
const REASONS = [["Too big", "It feels too big"], ["Don’t know how", "I don't know how to do this move, or what to say or write"], ["Don’t feel like it", "I just don't feel like it"], ["Do it for me", "I can't do this, please do it for me"], ["Not now", "I can't do it right now, I need a break"]] as const;
const GROUND = 126;
const TOP = 22;
const AWAY = "translate(620px, -520px) scale(1.4)";

function Sky({ share, isOver }: { share: number; isOver: boolean }) {
  const y = GROUND - (GROUND - TOP) * share;
  const x = 34 + 20 * share;
  return (
    <div className="sky" aria-hidden="true">
      <svg viewBox="0 0 112 156" preserveAspectRatio="xMidYMax meet">
        <path className="string" d={`M20 156Q${10 + 34 * share} ${(156 + y) / 2 + 14} ${x + 8} ${y + 20}`} />
        <g className="flyer" style={{ transform: isOver ? AWAY : `translate(${x}px, ${y - 8}px)` }}>
          <g className="sway">
            <path d="M34 0 13 4 19 15Z" fill="#f0683d" /><path d="M34 0 30 21 19 15Z" fill="#d63f12" />
            <path d="M13 4 9 26 19 15Z" fill="#d63f12" /><path d="M30 21 9 26 19 15Z" fill="#a82e0b" />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function LiftCard({ lift, act }: { lift: Lift; act: Act }) {
  const { goal, moves, at, mood, line, heard, startedAt, endedAt, restUntil } = lift;
  const now = useNow(endedAt === null);
  const order = (name: "done" | "ask" | "stop") => void act("/api/lift", { order: name });
  const isOver = mood === "over";
  const isAsking = mood === "listening";
  const isBusy = mood === "thinking";
  const move = moves[at];
  // While a move is read out, it is already in the heading.
  const isNews = line && line !== move?.say;
  return (
    <section className="lift" data-mood={mood} aria-label="Getting started">
      <Sky share={moves.length > 0 ? at / moves.length : 0} isOver={isOver} />
      <div className="words">
        <p className="num">{isOver ? `${moves.length} moves` : move ? `Move ${at + 1} of ${moves.length}, about ${move.minutes} min` : goal.split("\n")[0]}</p>
        <h2 role="status">{isOver ? `Off it goes. Done in ${clock((endedAt ?? now) - startedAt)}.` : restUntil ? `Back in ${clock(Math.max(0, restUntil - now))}` : move?.text ?? "Making it small…"}</h2>
        {isAsking ? <p className="hears"><Mic size={16} strokeWidth={1.75} aria-hidden="true" />What’s in the way? Say it, or tap one.</p>
          : isBusy && move ? <p>“{heard}” Making it easier…</p>
          : isNews && <p lang="hi">{line}</p>}
        {!isOver && move && (isAsking
          ? <div className="buttons">{REASONS.map(([label, text]) => <button className="btn" type="button" key={label} onClick={() => void act("/api/lift", { order: "answer", text })}>{label}</button>)}</div>
          : !isBusy && <div className="buttons"><button className="btn dark" type="button" onClick={() => order("done")}>Did it</button><button className="btn" type="button" onClick={() => order("ask")}>I’m stuck</button></div>)}
        <button className="round" type="button" onClick={() => order("stop")} aria-label={isOver ? "Close" : "Stop for now"}><X size={18} strokeWidth={1.75} /></button>
      </div>
    </section>
  );
}
