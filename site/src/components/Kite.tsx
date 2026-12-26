import { useId } from "react";

const CLOTH = "M50 4 96 48 50 104 4 48Z";
const [MAIN, SOFT, PALE] = ["var(--color-cloth)", "var(--color-cloth-2)", "var(--color-cloth-3)"];
const SHAPES = {
  half: <path d="M50 0V110H110V0Z" fill={SOFT} />,
  moon: <circle cx="50" cy="50" r="19" fill={PALE} />,
  eyes: <><circle cx="33" cy="44" r="9" fill={PALE} /><circle cx="67" cy="44" r="9" fill={PALE} /><circle cx="33" cy="44" r="4" fill={MAIN} /><circle cx="67" cy="44" r="4" fill={MAIN} /></>,
  chevrons: <path d="M-10 40 50 84 110 40V58L50 102 -10 58ZM-10 4 50 48 110 4V22L50 66 -10 22Z" fill={SOFT} />,
};
export type Pattern = keyof typeof SHAPES;

/** The app's paper kite: cloth, two sticks and a small tail. Orange is yours, and grey is what Kitefall did. */
export function Kite({ pattern, size, isOurs = false }: { pattern: Pattern; size: number; isOurs?: boolean }) {
  const clip = useId();
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 100 120" data-ours={isOurs || undefined} aria-hidden="true">
      <clipPath id={clip}><path d={CLOTH} /></clipPath>
      <path d="M50 96 37 118H63Z" fill={MAIN} />
      <path d={CLOTH} fill={MAIN} />
      <g clipPath={`url(#${clip})`}>{SHAPES[pattern]}<path d="M50 0V110H-10V0Z" fill="var(--color-crease)" /></g>
      <path d="M50 4V104M4 48Q50 6 96 48" fill="none" stroke="var(--color-stick)" strokeWidth="1.6" />
    </svg>
  );
}
