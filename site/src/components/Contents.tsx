"use client";
import { useEffect, useState } from "react";
import css from "./Contents.module.css";

/** The page's own menu. It follows along as you scroll. */
export function Contents({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0].id);
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) setActive(target.id); }, { rootMargin: "-20% 0px -70%" });
    for (const { id } of items) { const section = document.getElementById(id); if (section) watcher.observe(section); }
    return () => watcher.disconnect();
  }, [items]);
  return <nav className={css.contents} aria-label="On this page"><ol>{items.map(({ id, label }) => <li key={id}><a href={`#${id}`} aria-current={id === active ? "location" : undefined}>{label}</a></li>)}</ol></nav>;
}
