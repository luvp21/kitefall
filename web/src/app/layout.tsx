import type { Metadata, Viewport } from "next";
import { Mukta, Rozha_One } from "next/font/google";
import "./globals.css";

const body = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "600"], variable: "--font-body" });
const display = Rozha_One({ subsets: ["latin", "devanagari"], weight: "400", variable: "--font-display" });

export const metadata: Metadata = {
  title: "Bada Bhai: khareedne se pehle pooch lo",
  description: "Tell Bada Bhai what you want to buy. He asks why, checks prices and gives you an honest verdict.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#8f1424", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi-Latn" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
