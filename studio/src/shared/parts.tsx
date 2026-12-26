import { Ban, Check, BookOpen, Clock3, FileText, Globe, Hand, Keyboard, LoaderCircle, MessageSquareText, MousePointer2, Plug, Search, SquareTerminal, Users, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { Question, Status, Step, StepKind } from "./types";

const STEP_ICONS: Record<StepKind, typeof Globe> = { search: Search, web: Globe, press: MousePointer2, type: Keyboard, command: SquareTerminal, file: FileText, skill: BookOpen, plugin: Plug, crew: Users, you: MessageSquareText };
export function StepLine({ step, isOneLine = false, hasDetail = false }: { step: Step; isOneLine?: boolean; hasDetail?: boolean }) {
  const Icon = STEP_ICONS[step.kind];
  return <span className={isOneLine ? "step one" : "step"}><Icon size={16} strokeWidth={1.5} aria-hidden="true" /><span>{step.text}{hasDetail && step.detail && <code>{step.detail}</code>}</span></span>;
}

const STATES: Record<Status | "yours", [label: string, icon: typeof Globe]> = {
  queued: ["Next in line", Clock3], working: ["Working", LoaderCircle], waiting: ["Needs you", Hand], done: ["Done", Check], yours: ["Your turn", Hand], failed: ["Didn’t finish", X], stopped: ["Stopped", Ban],
};
/** `ready` says what is left when the work is ready and only the user can end it. */
export function State({ status, time, ready }: { status: Status | "yours"; time?: string; ready?: string }) {
  const [word, Icon] = STATES[status];
  const label = status === "yours" && ready ? ready : word;
  return (
    <span className={`state ${status}`}>
      <Icon size={16} strokeWidth={1.75} className={status === "working" ? "spin" : undefined} aria-hidden="true" />
      <span className={status === "working" && time ? "sr" : undefined}>{label}</span>{time && <span className="num">{time}</span>}
    </span>
  );
}

/** Nothing final happens until one of these is pressed. */
export function Ask({ question, onAnswer }: { question: Question; onAnswer: (answer: string) => void }) {
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) onAnswer(text.trim()); };
  return (
    <div className="ask" role="group" aria-label="Kitefall needs you">
      <p>{question.kind === "approve" ? `${question.text}?` : question.text}</p>
      {question.detail && <pre>{question.detail}</pre>}
      {question.kind === "question"
        ? <form onSubmit={submit}><input value={text} onChange={(event) => setText(event.target.value)} aria-label="Your answer" placeholder="Your answer" /><button className="btn yes" type="submit">Answer</button></form>
        : <div><button className="btn yes" type="button" onClick={() => onAnswer("yes")}>{question.kind === "approve" ? "Yes, go ahead" : "I’ve done it"}</button><button className="btn" type="button" onClick={() => onAnswer("no")}>{question.kind === "approve" ? "No, don’t" : "Skip it"}</button></div>}
    </div>
  );
}

const PIECES = /(https?:\/\/[^\s)>\]]+|`[^`]+`)/;
function Piece({ text }: { text: string }) {
  if (text.startsWith("`") && text.length > 2) return <code>{text.slice(1, -1)}</code>;
  return text.startsWith("http") && URL.canParse(text) ? <a href={text} target="_blank" rel="noreferrer">{new URL(text).hostname.replace(/^www\./, "")}</a> : text;
}
/** The lines the agent kept. Web addresses in them become links, and commands are set as code. */
export function Kept({ text }: { text: string }) {
  const lines = text.split("\n").map((line) => line.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean);
  return <ul className="kept">{lines.map((line, index) => <li key={index}>{line.split(PIECES).map((part, at) => <Piece key={at} text={part} />)}</li>)}</ul>;
}
