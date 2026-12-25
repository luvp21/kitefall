import Link from "next/link";
import { PAGES, SITE } from "@/content/site";
import css from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={css.footer}>
      <div className="container">
        <div className={css.row}><p>Runs on your laptop. Listens and thinks with Sarvam.</p><nav aria-label="Footer">{PAGES.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}<a href={SITE.repo}>Source code</a></nav></div>
        <p className={css.mast} aria-hidden="true">Kitefall</p>
      </div>
    </footer>
  );
}
