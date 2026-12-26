import { Check as Tick, GraduationCap, LoaderCircle, Minus, X } from "lucide-react";
import { clock } from "./format";
import type { Check, Helper, Plan, Task } from "./types";

const FACTS_SHOWN = 2;
const siteOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : "");

/** How far the job is, as one thread with a knot for every step. */
export function PlanLine({ plan: { steps } }: { plan: Plan }) {
  const now = steps.findIndex(({ state }) => state === "doing");
  if (now < 0) return null;
  return (
    <div className="plan-line">
      <span className="threads" aria-hidden="true">{steps.map(({ text, state }, index) => <i key={index + text} data-state={state} />)}</span>
      <p><span>{steps[now].text}</span><span className="num">Step {now + 1} of {steps.length}</span></p>
    </div>
  );
}

function HelperSign({ state }: Pick<Helper, "state">) {
  if (state === "working") return <LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-label="Working" />;
  return state === "failed" ? <X size={16} strokeWidth={1.75} aria-label="Found nothing" /> : <Tick size={16} strokeWidth={2} aria-label="Back" />;
}

/** Helpers looking things up side by side, all held by the job that sent them. */
export function Helpers({ helpers, now, isBrief = false }: { helpers: readonly Helper[]; now: number; isBrief?: boolean }) {
  return (
    <ul className="helpers" data-brief={isBrief}>
      {helpers.map(({ id, name, state, doing, facts, missing, startedAt, endedAt }) => (
        <li key={id} data-state={state}>
          <p><HelperSign state={state} /><b>{name}</b><time className="num">{clock((endedAt ?? now) - startedAt)}</time></p>
          {state === "working" ? <p className="doing" key={doing}>{doing}</p>
            : facts.length === 0 ? <p className="doing">{missing || "Found nothing"}</p>
            : isBrief ? <p className="doing">{facts.length} facts found</p>
            : facts.slice(0, FACTS_SHOWN).map(({ text, source }) => <p className="found" key={text}><span>{text}</span><small>{siteOf(source)}</small></p>)}
        </li>
      ))}
    </ul>
  );
}

/** Every fact a helper brought back, with the page it is from. */
export function Facts({ helpers }: { helpers: readonly Helper[] }) {
  return (
    <div className="facts">
      {helpers.map(({ id, name, facts, missing }) => (
        <details key={id}>
          <summary><b>{name}</b><span className="muted num">{facts.length} {facts.length === 1 ? "fact" : "facts"}</span></summary>
          <ul>
            {facts.map(({ text, source, isSeen }) => <li key={text}>{text} {isSeen && siteOf(source) ? <a href={source} target="_blank" rel="noreferrer">{siteOf(source)}</a> : <em>Not confirmed</em>}</li>)}
            {missing && <li className="muted">Not found: {missing}</li>}
          </ul>
        </details>
      ))}
    </div>
  );
}

/** What the work has to do, ticked off by a second agent that didn't do it. */
export function CheckList({ check: { state, doing, points, round, isReadBack }, plan }: { check: Check; plan: Plan | null }) {
  const isChecking = state === "checking";
  const waiting = points.length === 0 ? (plan?.doneWhen ?? []).map((what) => ({ what, isMet: null, proof: "" })) : points.map((point) => (isChecking && !point.isMet ? { ...point, isMet: null, proof: "" } : point));
  return (
    <div className="check-list" data-state={state}>
      <h3>{isChecking && <LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-hidden="true" />}{isChecking ? (round > 1 ? "Checking what was put right" : "A second agent checks the work") : state !== "passed" ? "Checked, and not everything is right" : isReadBack ? "Read back from the page" : "Checked by a second agent"}</h3>
      {isChecking && doing && <p className="doing" key={doing}>{doing}</p>}
      <ul>
        {waiting.map(({ what, isMet, proof }, index) => {
          const Sign = isMet === null ? Minus : isMet ? Tick : X;
          return <li key={what} data-met={isMet} style={{ animationDelay: `${index * 90}ms` }}><Sign size={16} strokeWidth={2} aria-label={isMet === null ? "Not checked yet" : isMet ? "Right" : "Not right"} /><span>{what}{proof && <small>{proof}</small>}</span></li>;
        })}
      </ul>
    </div>
  );
}

/** One line under a finished job. Nothing at all if nobody checked it. */
export function CheckedLine({ check }: { check: Check | null }) {
  if (!check || check.state === "checking" || check.points.length === 0) return null;
  const right = check.points.filter(({ isMet }) => isMet).length;
  const isAllRight = right === check.points.length;
  const Sign = isAllRight ? Tick : X;
  const how = check.isReadBack ? "Read back from the page" : "Checked by a second agent";
  return <p className="checked num" data-good={isAllRight}><Sign size={16} strokeWidth={2} aria-hidden="true" />{isAllRight ? `${how}, ${right} of ${right} right` : `${how}, ${check.points.length - right} of ${check.points.length} still not right`}</p>;
}

/** What this job taught Kitefall: a correction to keep as a habit, if the user wants that, and how such a job is done. */
export function Learned({ task: { id, status, offer, learned }, act }: { task: Task; act: (path: string, body: unknown) => unknown }) {
  if (status !== "done" || (!offer && !learned)) return null;
  const settle = (isKept: boolean) => void act("/api/way", { id, isKept });
  return (
    <>
      {learned && <p className="checked learned"><GraduationCap size={16} strokeWidth={1.75} aria-hidden="true" />Learned how to do this kind of job</p>}
      {offer && (
        <div className="habit" role="group" aria-label="Keep this as a habit?">
          <p>Should I always do this? <b>{offer.text}</b></p>
          <div><button className="btn yes" type="button" onClick={() => settle(true)}>Always</button><button className="btn" type="button" onClick={() => settle(false)}>Only this time</button></div>
        </div>
      )}
    </>
  );
}
