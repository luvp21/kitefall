"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const SYSTEMS = { ubuntu: ["Install on Ubuntu", "Trying needs no account. Installing needs a Sarvam API key."], mac: ["Install on your Mac", "Trying needs no account. Installing needs a Sarvam API key."], other: ["Install Kitefall", "Trying needs no account. Installing works on Ubuntu and macOS."] } as const;

function readSystem(): keyof typeof SYSTEMS {
  const { userAgent } = navigator;
  if (/Android|iPhone|iPad|CrOS|Windows/.test(userAgent)) return "other";
  return /Macintosh/.test(userAgent) ? "mac" : /Linux/.test(userAgent) ? "ubuntu" : "other";
}

/** Try it first, or install it. The second button names the laptop you are on. */
export function Get() {
  const [label, note] = SYSTEMS[useSyncExternalStore(() => () => {}, readSystem, () => "other" as const)];
  return (
    <div>
      <p className="actions"><Link className="btn btn--primary" href="/try">Try it live</Link><Link className="btn" href="/install">{label}</Link></p>
      <p className="note">{note}</p>
    </div>
  );
}
