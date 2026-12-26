import "@fontsource-variable/anek-latin/index.css";
import "@fontsource-variable/anek-devanagari/index.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import "../shared/base.css";
import "../shared/bench.css";
import "../shared/ring.css";
import "../shared/order.css";
import "./shell.css";
import "./line.css";
import "./live.css";
import "./pages.css";
import "./sky.css";
import { Theme } from "@astryxdesign/core/theme";
import { createRoot } from "react-dom/client";
import { kitefallTheme } from "../shared/theme";
import { App } from "./App";
import { useLook } from "./useLook";

function Root() {
  const [look, setLook] = useLook();
  return <Theme theme={kitefallTheme} mode={look}><App look={look} setLook={setLook} /></Theme>;
}

const root = document.getElementById("root");
if (!root) throw new Error("The page has no root");
createRoot(root).render(<Root />);
