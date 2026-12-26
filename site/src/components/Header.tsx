"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PAGES, SITE } from "@/content/site";
import { Mark } from "./Mark";
import css from "./Header.module.css";

const LIFTS_AFTER = 40;

export function Header() {
  const path = usePathname();
  const [isLifted, setIsLifted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    const read = () => setIsLifted(scrollY > LIFTS_AFTER);
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    const close = ({ key }: KeyboardEvent) => { if (key === "Escape") setIsOpen(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [isOpen]);
  const links = PAGES.filter(({ href }) => href !== "/install").map(({ href, label }) => <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} onClick={() => setIsOpen(false)}>{label}</Link>);
  return (
    <header className={css.header} data-lifted={isLifted || isOpen}>
      <div className={css.bar}>
        <Link className={css.brand} href="/" aria-label="Kitefall, home" onClick={() => setIsOpen(false)}><Mark />{SITE.name}</Link>
        <nav className={css.links} aria-label="Main">{links}<a href={SITE.repo}>GitHub</a></nav>
        <Link className="btn btn--primary btn--small" href="/install">Install</Link>
        <button className={css.toggle} type="button" aria-expanded={isOpen} aria-controls="menu" aria-label={isOpen ? "Close the menu" : "Open the menu"} onClick={() => setIsOpen(!isOpen)}>{isOpen ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}</button>
      </div>
      <nav className={css.sheet} id="menu" aria-label="Menu" hidden={!isOpen}>{links}<a href={SITE.repo}>GitHub</a></nav>
    </header>
  );
}
