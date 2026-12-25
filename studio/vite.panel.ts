import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The side panel in the Chrome extension. Not minified: some functions are sent into web pages as text and must stay whole. */
export default defineConfig({
  root: "src/panel", base: "./", plugins: [react()],
  build: { outDir: "../../../agent/extension/app", emptyOutDir: true, target: "esnext", minify: false, assetsInlineLimit: 0, modulePreload: false, chunkSizeWarningLimit: 3000, rolldownOptions: { input: { panel: "src/panel/panel.html", mic: "src/panel/mic.html" } } },
});
