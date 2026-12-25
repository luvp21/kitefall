import { ImageResponse } from "next/og";

export const alt = "Kitefall. Let go. It gets done.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Picture() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, color: "#15212e", background: "linear-gradient(#8fbde2, #c9e0f1 60%, #f4f6f8)" }}>
      <div style={{ display: "flex", fontSize: 40 }}>Kitefall</div>
      <svg width="250" height="250" viewBox="0 0 24 24" style={{ position: "absolute", top: 70, right: 100 }}>
        <path d="M21.5 2.5 9.2 4.6 12.6 11.4Z" fill="#f0683d" /><path d="M21.5 2.5 19.4 14.8 12.6 11.4Z" fill="#d63f12" /><path d="M9.2 4.6 6.9 17.1 12.6 11.4Z" fill="#d63f12" /><path d="M19.4 14.8 6.9 17.1 12.6 11.4Z" fill="#a82e0b" />
        <path d="M6.9 17.1C5.2 18.6 6.6 20 5 21.2 4 22 2.9 21.7 2.4 21" fill="none" stroke="#15212e" strokeWidth="0.25" />
      </svg>
      <div style={{ display: "flex", flexDirection: "column" }}><div style={{ fontSize: 112, letterSpacing: -5, lineHeight: 1 }}>Let go. It gets done.</div><div style={{ marginTop: 28, fontSize: 36 }}>Say everything you’ve put off. It happens on your laptop.</div></div>
    </div>, size,
  );
}
