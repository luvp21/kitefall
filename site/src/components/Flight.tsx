"use client";
import { type ReactNode, useEffect, useRef } from "react";
import { flyKite } from "@/lib/kite";
import { Mark } from "./Mark";
import css from "./Flight.module.css";

/** The opening, with a small kite tied to whatever holds `data-knot`. */
export function Flight({ children }: { children: ReactNode }) {
  const area = useRef<HTMLElement>(null);
  useEffect(() => (area.current ? flyKite(area.current) : undefined), []);
  return (
    <section className={css.hero} ref={area}>
      <canvas className={css.string} data-string aria-hidden="true" />
      <button className={css.kite} type="button" data-kite aria-label="Let go of the kite"><Mark size="100%" hasString={false} /></button>
      {children}
    </section>
  );
}
