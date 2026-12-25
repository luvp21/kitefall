import { X } from "lucide-react";
import { useNow } from "../shared/agent";
import { clock } from "../shared/format";
import type { Sitting } from "../shared/types";

const BROWS = [0, 8, 16, 24];
const MOUTHS = ["M41 63Q50 70 59 63", "M42 65Q50 66 58 63", "M42 66Q50 63 58 66", "M41 68Q50 60 59 68"];

/** She is a kite too: the same four panels, with a bindi, jhumke and eyebrows that say it all. */
function Face({ level }: { level: number }) {
  const tilt = BROWS[level];
  return (
    <svg className="face" viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 4 12 48 50 96 88 48Z" fill="#a82e0b" />
      <path d="M50 4 12 48 50 48Z" fill="#d63f12" /><path d="M50 4 88 48 50 48Z" fill="#f0683d" />
      <path d="M50 20C31 20 25 36 26 50c1 17 13 29 24 29s23-12 24-29C75 36 69 20 50 20Z" fill="#f3c9a2" />
      <path d="M50 20C31 20 25 36 26 50c5-9 15-13 24-25 9 12 19 16 24 25C75 36 69 20 50 20Z" fill="#15212e" />
      <circle cx="50" cy="37" r="2.6" fill="#d63f12" />
      <g className="eyes"><ellipse cx="40" cy="50" rx="6" ry="4.6" fill="#fff" /><ellipse cx="60" cy="50" rx="6" ry="4.6" fill="#fff" /></g>
      <g className="pupils"><circle cx="40" cy="50" r="2.7" fill="#15212e" /><circle cx="60" cy="50" r="2.7" fill="#15212e" /></g>
      <g stroke="#15212e" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path className="brow" d="M34 42.500Q40 39.5 46 42.5" style={{ transform: `rotate(${tilt}deg)`, transformOrigin: "40px 42px" }} />
        <path className="brow" d="M54 42.500Q60 39.5 66 42.5" style={{ transform: `rotate(${-tilt}deg)`, transformOrigin: "60px 42px" }} />
        <path className="mouth" d={MOUTHS[level]} stroke="#8f2b0c" />
      </g>
      <g fill="#e0a526"><circle cx="25" cy="58" r="2.2" /><path d="M21.5 65a3.5 3.5 0 0 1 7 0Z" /><circle cx="75" cy="58" r="2.2" /><path d="M71.5 65a3.5 3.5 0 0 1 7 0Z" /></g>
    </svg>
  );
}

export function Mummy({ sitting, onLeave }: { sitting: Sitting; onLeave: () => void }) {
  const { goal, mood, level, caught, line, heard, endsAt, restUntil } = sitting;
  const now = useNow(true);
  const left = clock(Math.max(0, (restUntil ?? endsAt) - now));
  return (
    <section className="mummy" data-mood={mood} aria-label="Mummy is sitting with you">
      <Face level={mood === "resting" ? 0 : level} />
      <div>
        <blockquote lang="hi" role="status">{line}</blockquote>
        {mood === "listening" ? <p className="hears">Listening. Tell her.</p>
          : heard ? <p>You: {heard}</p>
          : <p>{goal}</p>}
        <p className="num">{restUntil ? `Break, ${left} left` : `${left} left`}{caught > 0 && `, caught you ${caught === 1 ? "once" : caught === 2 ? "twice" : `${caught} times`}`}</p>
      </div>
      <button className="round" type="button" onClick={onLeave} aria-label="Send Mummy away"><X size={18} strokeWidth={1.75} /></button>
    </section>
  );
}
