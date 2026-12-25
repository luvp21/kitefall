import { neutralTheme } from "@astryxdesign/theme-neutral";
import { defineTheme } from "@astryxdesign/core/theme";

const INK: [string, string] = ["#171716", "#ededea"];
const INK_2: [string, string] = ["#5b5b58", "#a8a8a3"];
const SURFACE: [string, string] = ["#ffffff", "#1c1c1b"];
const DONE: [string, string] = ["#1c7a4a", "#62c192"];

/** Kitefall's look on top of Astryx, light and dark. The same values as tokens.css. */
export const kitefallTheme = defineTheme({
  name: "kitefall",
  extends: neutralTheme,
  typography: {
    scale: { base: 15, ratio: 1.2 },
    body: { family: "Anek Latin Variable", fallbacks: "\"Anek Devanagari Variable\", system-ui, sans-serif" },
    heading: { family: "Anek Latin Variable", fallbacks: "\"Anek Devanagari Variable\", system-ui, sans-serif", weights: { 1: "medium", 2: "medium", 3: "medium", 4: "medium" } },
  },
  tokens: {
    "--color-accent": INK, "--color-on-accent": ["#ffffff", "#121211"], "--color-accent-muted": ["#17171614", "#ededea1f"], "--color-text-accent": INK, "--color-icon-accent": INK,
    "--color-background-body": ["#f3f3f1", "#121211"], "--color-background-surface": SURFACE, "--color-background-card": SURFACE, "--color-background-popover": ["#ffffff", "#232322"], "--color-background-muted": ["#e9e9e6", "#292927"],
    "--color-text-primary": INK, "--color-text-secondary": INK_2, "--color-icon-primary": INK, "--color-icon-secondary": INK_2,
    "--color-border": ["#17171617", "#ededea17"], "--color-border-emphasized": ["#1717162b", "#ededea2e"], "--color-border-control": ["#1717162b", "#ededea2e"],
    "--color-success": DONE, "--color-text-success": DONE,
    "--radius-element": "9px", "--radius-container": "12px",
  },
});
