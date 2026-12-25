import type { ThemeMode } from "@astryxdesign/core/theme";
import { useState } from "react";

const KEY = "kitefall-look";
const LOOKS = ["system", "light", "dark"] as const satisfies readonly ThemeMode[];
export type Look = (typeof LOOKS)[number];
const isLook = (value: string | null): value is Look => LOOKS.some((look) => look === value);

/** Light, dark, or whatever the laptop is set to. Kept in this browser. */
export function useLook(): [Look, (look: Look) => void] {
  const [look, setLook] = useState<Look>(() => { const saved = localStorage.getItem(KEY); return isLook(saved) ? saved : "system"; });
  return [look, (next) => { localStorage.setItem(KEY, next); setLook(next); }];
}
