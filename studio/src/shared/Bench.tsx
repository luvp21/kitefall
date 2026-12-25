import { Check, X } from "lucide-react";
import type { Bench as BenchState, Change, Checks } from "./types";

const SIGNS = { same: "", added: "+", removed: "−", gap: "" };

function ChangeView({ change }: { change: Change }) {
  return (
    <figure className="change">
      <figcaption><b>{change.path}</b>{change.isNew && <span>New file</span>}<span className="num"><ins>+{change.added}</ins>{change.removed > 0 && <del>−{change.removed}</del>}</span></figcaption>
      {/* A new edit starts from the top again, and its lines come in one by one. */}
      <ol key={`${change.path} ${change.lines.map(({ text }) => text).join("\n")}`}>
        {change.lines.map((line, index) => (
          <li key={index} data-mark={line.mark} style={{ animationDelay: `${Math.min(index, 20) * 25}ms` }}>
            <span className="num">{line.number}</span><i>{SIGNS[line.mark]}</i><code>{line.mark === "gap" ? "⋯" : line.text}</code>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export function ChecksView({ checks, isBrief = false }: { checks: Checks; isBrief?: boolean }) {
  const all = checks.passed + checks.failed;
  const isGood = checks.failed === 0;
  const Icon = isGood ? Check : X;
  return (
    <div className="checks" data-good={isGood}>
      <p className="num"><Icon size={16} strokeWidth={2} aria-hidden="true" />{checks.passed} of {all} tests pass</p>
      {!isBrief && checks.tests.length > 0 && (
        <ul>{checks.tests.map(({ name, isPassed }, index) => {
          const Sign = isPassed ? Check : X;
          return <li key={name} data-good={isPassed} style={{ transitionDelay: `${index * 70}ms` }}><Sign size={14} strokeWidth={2} aria-label={isPassed ? "Passed" : "Failed"} /><span>{name}</span></li>;
        })}</ul>
      )}
    </div>
  );
}

export const hasBench = (bench: BenchState | null): bench is BenchState => Boolean(bench && (bench.change || bench.checks || bench.output));

/** The files, tests and output of a job that works in the folder instead of in Chrome. */
export function Bench({ bench: { change, checks, output } }: { bench: BenchState }) {
  // Once the tests can be shown properly, their raw output only says the same thing again.
  const hasOutput = Boolean(output) && !(change && checks);
  return (
    <div className="bench">
      {change && <ChangeView change={change} />}
      {hasOutput && <pre className="output">{output}</pre>}
      {checks && <ChecksView checks={checks} />}
    </div>
  );
}
