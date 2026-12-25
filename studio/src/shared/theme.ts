import { neutralTheme } from "@astryxdesign/theme-neutral";
import { defineTheme } from "@astryxdesign/core/theme";

/** Kitefall's look on top of Astryx: cool paper, blue-black ink, and one orange that always means "you". */
export const kitefallTheme = defineTheme({
  name: "kitefall",
  extends: neutralTheme,
  typography: {
    scale: { base: 14, ratio: 1.2 },
    body: { family: "Figtree Variable", fallbacks: "system-ui, sans-serif" },
    heading: { family: "Instrument Sans Variable", fallbacks: "system-ui, sans-serif", weights: { 1: "medium", 2: "medium", 3: "medium", 4: "medium" } },
  },
  tokens: {
    "--color-accent": "#15212e", "--color-on-accent": "#ffffff", "--color-accent-muted": "#15212e14", "--color-text-accent": "#15212e", "--color-icon-accent": "#15212e",
    "--color-background-body": "#f4f6f8", "--color-background-surface": "#ffffff", "--color-background-card": "#ffffff", "--color-background-popover": "#ffffff", "--color-background-muted": "#edf1f4",
    "--color-text-primary": "#15212e", "--color-text-secondary": "#526072", "--color-icon-primary": "#15212e", "--color-icon-secondary": "#526072",
    "--color-border": "#15212e1a", "--color-border-emphasized": "#15212e2e", "--color-border-control": "#15212e33",
    "--color-success": "#1c7a4a", "--color-text-success": "#1c7a4a",
  },
});
