import { useEffect, useRef, useState } from "react";
import type { Health } from "../shared/types";

const SECONDS = 48;
const [WIDTH, HEIGHT] = [96, 24];

/** How hard this laptop is working, over the last 48 seconds. */
export function Machine({ health }: { health: Health | null }) {
  const [past, setPast] = useState<number[]>([]);
  const last = useRef<Health | null>(null);
  useEffect(() => {
    if (!health || health === last.current) return;
    last.current = health;
    setPast((old) => [...old, health.cpu].slice(-SECONDS));
  }, [health]);
  if (!health) return <div className="machine" />;
  const x = (index: number) => WIDTH - (past.length - 1 - index) * (WIDTH / (SECONDS - 1));
  const y = (value: number) => HEIGHT - 1 - (value / 100) * (HEIGHT - 2);
  const line = past.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  return (
    <div className="machine num" role="group" aria-label="This laptop">
      <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {past.length > 1 && <><polygon points={`${x(0)},${HEIGHT} ${line} ${WIDTH},${HEIGHT}`} fill="currentColor" opacity=".1" /><polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></>}
      </svg>
      <span><b>{health.cpu}%</b> CPU</span>
      <span><b>{health.memoryGb.toFixed(1)}</b> of {health.totalGb} GB</span>
    </div>
  );
}
