import { Ban, Check, FileText, Globe, Hand, Keyboard, LoaderCircle, MousePointer2, Search, SquareTerminal } from "lucide-react";
import type { Status, Step, StepKind } from "@/lib/replay";
import css from "./JobParts.module.css";

const STEP_ICONS: Record<StepKind, typeof Globe> = { search: Search, web: Globe, press: MousePointer2, type: Keyboard, command: SquareTerminal, file: FileText };
export function StepLine({ step }: { step: Step }) {
  const Icon = STEP_ICONS[step.kind];
  return <span className={css.step}><Icon size={16} strokeWidth={1.5} aria-hidden="true" /><span>{step.text}</span></span>;
}

const STATES: Record<Status, [label: string, icon: typeof Globe]> = { working: ["Working", LoaderCircle], waiting: ["Needs you", Hand], done: ["Done", Check], stopped: ["Stopped", Ban] };
export function State({ status, time }: { status: Status; time: string }) {
  const [label, Icon] = STATES[status];
  return <span className={css.state} data-status={status}><Icon size={16} strokeWidth={1.75} aria-hidden="true" /><span className={status === "working" ? "sr" : undefined}>{label}</span><span className="num">{time}</span></span>;
}
