"use client";
import Link from "next/link";
import { useState } from "react";
import { KITES } from "@/content/home";
import { Kite } from "./Kite";
import css from "./Loose.module.css";

const KNOT = { x: 50, y: 100 };

function lineOf(cut: string[]): string {
  if (cut.length === 0) return "Press one and see how it feels.";
  if (cut.length === KITES.length) return "Clear sky. Now do it with the real ones.";
  return `Cut loose! ${KITES.length - cut.length} still up there.`;
}

/** The app's Sky page, to try. Pressing a kite cuts its string, and it falls. */
export function Loose() {
  const [cut, setCut] = useState<string[]>([]);
  return (
    <section className={css.night}>
      <div className={`${css.words} container`}>
        <h2>Everything you put off is a kite. Cut one loose.</h2>
        <p className="lead" role="status">{lineOf(cut)}</p>
      </div>
      <div className={css.air}>
        <svg className={css.strings} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {KITES.map(({ name, x, y }) => <path key={name} data-cut={cut.includes(name)} d={`M${x} ${y}Q${(x + KNOT.x) / 2} ${y + (KNOT.y - y) * 0.75} ${KNOT.x} ${KNOT.y}`} />)}
        </svg>
        {KITES.map(({ name, putOff, pattern, size, x, y }) => (
          <button className={css.kite} type="button" key={name} data-cut={cut.includes(name)} disabled={cut.includes(name)} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => setCut([...cut, name])} aria-label={`Cut “${name}” loose`}>
            <span className={css.label}><b>{name}</b>put off {putOff}</span>
            <span className={css.cloth}><Kite pattern={pattern} size={size} /></span>
          </button>
        ))}
      </div>
      <p className={css.go}><Link className="btn" href="/install">Install Kitefall</Link></p>
    </section>
  );
}
