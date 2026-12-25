import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The app the agent serves on this laptop. */
export default defineConfig({
  root: "src/app", plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:4747" } },
  build: { outDir: "../../../agent/ui", emptyOutDir: true, target: "esnext", assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
