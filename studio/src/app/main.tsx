import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource-variable/figtree/index.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import "../shared/base.css";
import "./app.css";
import "./sky.css";
import { Theme } from "@astryxdesign/core/theme";
import { createRoot } from "react-dom/client";
import { kitefallTheme } from "../shared/theme";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("The page has no root");
createRoot(root).render(<Theme theme={kitefallTheme} mode="light"><App /></Theme>);
