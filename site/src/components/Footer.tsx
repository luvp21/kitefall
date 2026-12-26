import Link from "next/link";
import { PAGES, SITE } from "@/content/site";
import { Kite, type Pattern } from "./Kite";
import css from "./Footer.module.css";

/** What was cut loose further up has to land somewhere, so it lies on the letters. `at` is in percent of the word, and `up` and `wide` are in ems of it. */
const FALLEN: { pattern: Pattern; wide: number; at: number; up: number; turn: number; isOurs?: boolean }[] = [
  { pattern: "half", wide: 0.21, at: 10, up: 0.53, turn: 104, isOurs: true }, { pattern: "chevrons", wide: 0.27, at: 48, up: 0.375, turn: 78 },
  { pattern: "eyes", wide: 0.22, at: 79, up: 0.385, turn: -98 }, { pattern: "chevrons", wide: 0.17, at: 95, up: 0.54, turn: -70, isOurs: true },
];
const DRAWN_AT = 100;

export function Footer() {
  return (
    <footer className={css.footer}>
      <div className="container">
        <div className={css.end}><h2>What are you still carrying?</h2><p className="actions"><Link className="btn" href="/install">Install Kitefall</Link></p></div>
        <div className={css.mast} aria-hidden="true">
          {FALLEN.map(({ at, up, wide, turn, ...kite }) => <span key={at} style={{ left: `${at}%`, bottom: `${up}em`, width: `${wide}em`, rotate: `${turn}deg` }}><Kite {...kite} size={DRAWN_AT} /></span>)}
          <p>Kitefall</p>
        </div>
        <div className={css.row}><p>Runs on your laptop. Listens and thinks with Sarvam.</p><nav aria-label="Footer">{PAGES.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}<a href={SITE.repo}>Source code</a></nav></div>
      </div>
    </footer>
  );
}
