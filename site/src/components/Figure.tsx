"use client";
import { Exploded, Laptop, Padlock, Phone, Plug, Terminal, Vault } from "@lucasmarkes/hairline/react";

const FIGURES = { exploded: Exploded, laptop: Laptop, padlock: Padlock, phone: Phone, plug: Plug, terminal: Terminal, vault: Vault };
export type FigureName = keyof typeof FIGURES;

/** A small line drawing that answers the pointer. */
export function Figure({ name }: { name: FigureName }) {
  const Drawing = FIGURES[name];
  return <Drawing className="figure" theme="light" aria-hidden="true" />;
}
