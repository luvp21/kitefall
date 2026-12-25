"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import css from "./Command.module.css";

const SHOWN_FOR_MS = 1600;

/** Commands to run, ready to copy. */
export function Command({ lines }: { lines: string[] }) {
  const [state, setState] = useState<"idle" | "copied" | "blocked">("idle");
  async function copy() {
    const isCopied = await navigator.clipboard.writeText(lines.join("\n")).then(() => true, () => false);
    setState(isCopied ? "copied" : "blocked");
    setTimeout(() => setState("idle"), SHOWN_FOR_MS);
  }
  return (
    <div className={css.command}>
      <pre><code>{lines.map((line) => <span key={line}>{line}</span>)}</code></pre>
      <button type="button" onClick={copy}>{state === "copied" ? <Check size={16} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.75} aria-hidden="true" />}<span aria-live="polite">{{ idle: "Copy", copied: "Copied", blocked: "Select it" }[state]}</span></button>
    </div>
  );
}
