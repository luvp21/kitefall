import type { Metadata } from "next";
import { BubblePanel } from "@/components/BubblePanel";

export const metadata: Metadata = { title: "Bada Bhai", robots: { index: false } };

/** Shown by the Android app over a shopping app. */
export default function BubblePage() {
  return <BubblePanel />;
}
