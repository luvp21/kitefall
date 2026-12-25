import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource-variable/figtree/index.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import "../shared/base.css";
import "./panel.css";
import { Theme } from "@astryxdesign/core/theme";
import { createRoot } from "react-dom/client";
import { kitefallTheme } from "../shared/theme";
import { Panel } from "./Panel";

const root = document.getElementById("root");
const { id: windowId } = await chrome.windows.getCurrent();
if (!root || windowId === undefined) throw new Error("The panel has no window");
createRoot(root).render(<Theme theme={kitefallTheme} mode="light"><Panel windowId={windowId} /></Theme>);
