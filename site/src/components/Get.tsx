"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const SYSTEMS = { ubuntu: ["Install on Ubuntu", "One command. You bring a Sarvam API key."], mac: ["Install on your Mac", "One command. You bring a Sarvam API key."], other: ["Install Kitefall", "For laptops with Ubuntu or macOS."] } as const;

function readSystem(): keyof typeof SYSTEMS {
  const { userAgent } = navigator;
  if (/Android|iPhone|iPad|CrOS|Windows/.test(userAgent)) return "other";
  return /Macintosh/.test(userAgent) ? "mac" : /Linux/.test(userAgent) ? "ubuntu" : "other";
}

/** The way to install it, which names the laptop you are on. */
export function Get() {
  const [label, note] = SYSTEMS[useSyncExternalStore(() => () => {}, readSystem, () => "other" as const)];
  return (
    <div>
      <p className="actions"><Link className="btn btn--primary" href="/install">{label}</Link><Link className="btn" href="/showcase">Watch it work</Link></p>
      <p className="note">{note}</p>
    </div>
  );
}
