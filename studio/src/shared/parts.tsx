import { Ban, Check, Clock3, FileText, Globe, Hand, Keyboard, LoaderCircle, MousePointer2, Search, SquareTerminal, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { Question, Status, Step, StepKind } from "./types";

const STEP_ICONS: Record<StepKind, typeof Globe> = { search: Search, web: Globe, press: MousePointer2, type: Keyboard, command: SquareTerminal, file: FileText };
export function StepLine({ step, isOneLine = false, hasDetail = false }: { step: Step; isOneLine?: boolean; hasDetail?: boolean }) {
  const Icon = STEP_ICONS[step.kind];
  return <span className={isOneLine ? "step one" : "step"}><Icon size={16} strokeWidth={1.5} aria-hidden="true" /><span>{step.text}{hasDetail && step.detail && <code>{step.detail}</code>}</span></span>;
}

const STATES: Record<Status, [label: string, icon: typeof Globe]> = {
  queued: ["Next in line", Clock3], working: ["Working", LoaderCircle], waiting: ["Needs you", Hand], done: ["Done", Check], failed: ["Didn’t finish", X], stopped: ["Stopped", Ban],
};
export function State({ status, time }: { status: Status; time?: string }) {
  const [label, Icon] = STATES[status];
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
