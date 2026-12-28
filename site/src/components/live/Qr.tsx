import { create } from "qrcode";

const FINDER = 7;
const QUIET = 3;

/** A code to scan with a phone. It is all squares: with round dots or corners, not every camera could read it. */
export function Qr({ value, label }: { value: string; label: string }) {
  const { modules: { size, data } } = create(value, { errorCorrectionLevel: "M" });
  const corners = [[0, 0], [size - FINDER, 0], [0, size - FINDER]];
  const isCorner = (x: number, y: number) => corners.some(([left, top]) => x >= left && x < left + FINDER && y >= top && y < top + FINDER);
  const squares = Array.from(data, (isOn, at) => ({ isOn, x: at % size, y: Math.floor(at / size) })).filter(({ isOn, x, y }) => isOn && !isCorner(x, y));
  return (
    <svg viewBox={`${-QUIET} ${-QUIET} ${size + 2 * QUIET} ${size + 2 * QUIET}`} role="img" aria-label={label} fill="currentColor">
      <path shapeRendering="crispEdges" d={squares.map(({ x, y }) => `M${x} ${y}h1v1h-1z`).join("")} />
      {corners.map(([x, y]) => <g key={`${x},${y}`}><rect x={x + 0.5} y={y + 0.5} width="6" height="6" fill="none" stroke="currentColor" /><rect x={x + 2} y={y + 2} width="3" height="3" /></g>)}
    </svg>
  );
}
