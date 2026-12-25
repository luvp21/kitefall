import { useId } from "react";

/** Orange is always the user's, plain paper is Kitefall's, and gold is the first one after a quiet stretch. */
export type Tone = "yours" | "ours" | "gold";
const CLOTH = "M50 4 96 48 50 104 4 48Z";
const PATTERNS = 6;
const patternOf = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % PATTERNS;

/** A paper kite: cloth, two sticks and a small tail. The same job always gets the same pattern, so it is still itself once it is cut. */
export function Kite({ id, tone, size }: { id: string; tone: Tone; size: number }) {
  const clip = useId();
  const [main, soft, pale] = [1, 2, 3].map((step) => `var(--${tone}-${step})`);
  const shapes = [
    <path key="half" d="M50 0V110H110V0Z" fill={soft} />,
    <path key="band" d="M-10 44 60 -20 78 0 6 70ZM30 110 110 34V62L58 110Z" fill={soft} />,
    <circle key="moon" cx="50" cy="50" r="19" fill={pale} />,
    <g key="eyes"><circle cx="33" cy="44" r="9" fill={pale} /><circle cx="67" cy="44" r="9" fill={pale} /><circle cx="33" cy="44" r="4" fill={main} /><circle cx="67" cy="44" r="4" fill={main} /></g>,
    <path key="quarters" d="M50 0H110V48H50ZM-10 48H50V110H-10Z" fill={pale} />,
    <path key="chevrons" d="M-10 40 50 84 110 40V58L50 102 -10 58ZM-10 4 50 48 110 4V22L50 66 -10 22Z" fill={soft} />,
  ];
  return (
    <svg className="kite" width={size} height={size * 1.2} viewBox="0 0 100 120" aria-hidden="true">
      <clipPath id={clip}><path d={CLOTH} /></clipPath>
      <path d="M50 96 37 118H63Z" fill={main} />
      <path d={CLOTH} fill={main} />
      <g clipPath={`url(#${clip})`}>{shapes[patternOf(id)]}<path d="M50 0V110H-10V0Z" fill="var(--crease)" /></g>
      <path d="M50 4V104M4 48Q50 6 96 48" fill="none" stroke="var(--stick)" strokeWidth="1.6" />
    </svg>
  );
}
/** The longer it was put off, the bigger it hangs. */
export const sizeOf = (days: number) => Math.min(124, Math.round(46 + 14 * Math.log2(1 + days / 3)));
/** The same, small enough to sit in a list. */
export const smallSizeOf = (days: number) => Math.min(60, Math.round(28 + 5 * Math.log2(1 + days / 3)));
