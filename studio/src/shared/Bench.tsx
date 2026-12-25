import { Check, X } from "lucide-react";
import { pageAddress } from "./agent";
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

/** Whether there is something worth more room than the list of steps. */
export const hasBench = (bench: BenchState | null): bench is BenchState => Boolean(bench && (bench.draft || bench.change || bench.checks || bench.pages));

/** What Kitefall is writing at this moment. The newest line is always in view. */
function Draft({ text }: { text: string }) {
  return <pre className="draft" aria-label="Writing"><span>{text}<i aria-hidden="true" /></span></pre>;
}

/** Slides, document pages or a chart, as they look when opened. */
function PagesView({ id, pages: { count, at } }: { id: string; pages: NonNullable<BenchState["pages"]> }) {
  return (
    <ul className="pages" data-count={Math.min(count, 5)}>
      {Array.from({ length: count }, (_, index) => <li key={`${at} ${index}`} style={{ animationDelay: `${index * 90}ms` }}><img src={pageAddress(id, index, at)} alt={`Page ${index + 1}`} /></li>)}
    </ul>
  );
}

/** The files, tests and output of a job that works in the folder instead of in Chrome. */
export function Bench({ id, bench: { change, checks, output, pages, draft } }: { id: string; bench: BenchState }) {
  if (draft) return <div className="bench"><Draft text={draft} /></div>;
  if (pages) return <div className="bench"><PagesView id={id} pages={pages} /></div>;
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
