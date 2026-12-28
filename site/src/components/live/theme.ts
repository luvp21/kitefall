import { neutralTheme } from "@astryxdesign/theme-neutral";
import { defineTheme } from "@astryxdesign/core/theme";

/** Kitefall's look on top of Astryx, with the values of globals.css. After a change, build it again from site/:
 *  ../studio/node_modules/.bin/astryx theme build src/components/live/theme.ts */
export const siteTheme = defineTheme({
  name: "kitefall-site",
  extends: neutralTheme,
  typography: {
    scale: { base: 16, ratio: 1.2 },
    body: { family: "var(--font-latin)", fallbacks: "var(--font-hindi), system-ui, sans-serif" },
    heading: { family: "var(--font-latin)", fallbacks: "var(--font-hindi), system-ui, sans-serif", weights: { 1: "medium", 2: "medium", 3: "medium", 4: "medium" } },
  },
  tokens: {
    "--color-accent": "#171716", "--color-on-accent": "#f3f3f1", "--color-accent-muted": "#17171614", "--color-text-accent": "#171716", "--color-icon-accent": "#171716",
    "--color-background-body": "#f3f3f1", "--color-background-surface": "#ffffff", "--color-background-card": "#ffffff", "--color-background-popover": "#ffffff", "--color-background-muted": "#e9e9e6",
    "--color-text-primary": "#171716", "--color-text-secondary": "#5b5b58", "--color-icon-primary": "#171716", "--color-icon-secondary": "#5b5b58",
    "--color-border": "#17171617", "--color-border-emphasized": "#1717162b", "--color-border-control": "#1717162b",
    "--radius-element": "10px", "--radius-container": "16px",
  },
});
