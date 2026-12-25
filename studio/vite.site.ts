import { readFileSync } from "node:fs";
import { type Plugin, defineConfig } from "vite";

/** Puts shared pieces such as the menu into each page: <!-- part:menu --> */
const parts = (): Plugin => ({
  name: "parts",
  transformIndexHtml: { order: "pre", handler: (html, { path }) => html.replace(/<!-- part:(\w+) -->/g, (_, name) => readFileSync(new URL(`./site/parts/${name}.html`, import.meta.url), "utf8")).replaceAll(`href="${path.replace("index.html", "")}" data-page`, `href="${path.replace("index.html", "")}" aria-current="page"`) },
});

export default defineConfig({
  root: "site", plugins: [parts()],
  build: { outDir: "../dist/site", emptyOutDir: true, target: "es2023", rolldownOptions: { input: ["site/index.html", "site/showcase.html", "site/install.html"] } },
});
