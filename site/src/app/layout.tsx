import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE } from "@/content/site";
import "./globals.css";

const latin = Anek_Latin({ subsets: ["latin", "latin-ext"], variable: "--font-latin" });
const hindi = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-hindi", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  openGraph: { type: "website", siteName: SITE.name, title: SITE.title, description: SITE.description },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#f3f3f1" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${latin.variable} ${hindi.variable}`} data-scroll-behavior="smooth">
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
