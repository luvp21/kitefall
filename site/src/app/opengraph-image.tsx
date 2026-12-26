import { ImageResponse } from "next/og";
import { KITES } from "@/content/home";
import { sagInPixels } from "@/lib/sag";
import { headlineOn } from "@/lib/year";

export const alt = "Kitefall. Things you put off hang from a line, and it rises as they get done.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

const [TIE, LOWEST, KITE] = [128, 88, 92];

export default function Picture() {
  const loads = KITES.map(({ at, weight }) => ({ at, weight }));
  const places = sagInPixels(loads, loads, LOWEST).map((depth, index) => ({ x: (KITES[index].at / 100) * size.width, y: TIE + depth }));
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, color: "#171716", background: "#f3f3f1" }}>
      <svg width="1200" height="400" viewBox="0 0 1200 400" style={{ position: "absolute", top: 0, left: 0 }}>
        <path d={`M0 ${TIE}${places.map(({ x, y }) => `L${x} ${y}`).join("")}L1200 ${TIE}`} fill="none" stroke="#83837e" strokeWidth="3" />
        <path d="M1056 92V300" stroke="#83837e" strokeWidth="2" strokeDasharray="7 8" />
        {places.map(({ x, y }) => (
          <g key={x} transform={`translate(${x - KITE / 2} ${y + 16}) scale(${KITE / 100})`}>
            <path d="M50 -18V4" stroke="#83837e" strokeWidth="3" /><path d="M50 96 37 118H63Z" fill="#ea5220" /><path d="M50 4 96 48 50 104 4 48Z" fill="#ea5220" /><path d="M50 4 96 48 50 104Z" fill="#f9ab8d" />
          </g>
        ))}
      </svg>
      <div style={{ display: "flex", fontSize: 36 }}>Kitefall</div>
      <div style={{ display: "flex", flexDirection: "column" }}><div style={{ fontSize: 100, letterSpacing: -5, lineHeight: 1 }}>{headlineOn(new Date()).text}</div><div style={{ marginTop: 24, fontSize: 34, color: "#5b5b58" }}>Send Kitefall what you’ve put off. Your laptop does it.</div></div>
    </div>, size,
  );
}
