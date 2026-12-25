import { ListPlus, LoaderCircle, X } from "lucide-react";
import { useRef } from "react";
import type { List, ShowOnce, ShownStep } from "./useShowOnce";

const LISTS = ".xlsx,.ods,.csv,.txt,.docx,.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,.bmp";
const NOTED = 3;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Offers to type a whole list into the page that was handed over. */
export function AddList({ show }: { show: ShowOnce }) {
  const picker = useRef<HTMLInputElement>(null);
  if (show.phase.name !== "idle") return null;
  return (
    <>
      <input ref={picker} type="file" hidden accept={LISTS} aria-label="The list" onChange={({ target }) => { const [file] = target.files ?? []; target.value = ""; if (file) void show.begin(file); }} />
      <button className="btn wide" type="button" onClick={() => picker.current?.click()}><ListPlus size={16} strokeWidth={1.75} aria-hidden="true" />Type a whole list here</button>
    </>
  );
}

function Noted({ step: { kind, target, value } }: { step: ShownStep }) {
  const place = target.label || target.name || "A field";
  if (kind === "press") return <li>Pressed <b>{place}</b></li>;
  if (kind === "enter") return <li>Pressed <b>Enter</b></li>;
  if (kind === "private") return <li><b>{place}</b> is private, so it wasn’t read</li>;
  return <li>{place}: <b>{kind === "tick" ? (value === "yes" ? "ticked" : "not ticked") : value || "empty"}</b></li>;
}

function Watching({ show, list: { headers, rows, name, left }, isLearning }: { show: ShowOnce; list: List; isLearning: boolean }) {
  // A corrected field is shown once, the way it ended up.
  const noted = show.steps.map((step, index) => [index, step] as const).filter(([index, { kind, target }]) => !show.steps.slice(index + 1).some((later) => later.kind === kind && later.target.label === target.label && later.target.name === target.name));
  return (
    <>
      <p>“{name}” has {plural(rows.length, "row")}{left > 0 && `, the first ones of ${rows.length + left}`}. Type this one, or any other, until it’s saved. Kitefall watches how you do it.</p>
      <dl className="row-to-type">{headers.map((header, index) => <div key={`${index}-${header}`}><dt>{header}</dt><dd>{rows[0][index] || "Empty"}</dd></div>)}</dl>
      {noted.length > 0 && <ol className="noted" aria-label="What Kitefall saw" aria-live="polite">{noted.slice(-NOTED).map(([at, step]) => <Noted key={at} step={step} />)}</ol>}
      <div className="choices">
        <button className="btn yes" type="button" disabled={!show.isSaved || isLearning} onClick={() => void show.finish()}>{isLearning ? <><LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-hidden="true" />Working it out</> : "That row is saved"}</button>
      </div>
    </>
  );
}

/** Everything that was read, to look over before it is typed anywhere. */
function WholeList({ headers, rows, sent }: List) {
  return (
    <details className="whole-list" open={sent > 0}>
      <summary>{sent > 0 ? "Read from paper, so look it over" : "See the whole list"}</summary>
      <div tabIndex={0} role="region" aria-label="The whole list"><table><thead><tr>{headers.map((header, index) => <th key={index}>{header}</th>)}</tr></thead><tbody>{rows.map((row, at) => <tr key={at}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody></table></div>
    </details>
  );
}

function Checking({ show, list, review: { pairs, same, presses, unused, shown, left, count } }: { show: ShowOnce; list: List; review: Extract<ShowOnce["phase"], { name: "review" }>["review"] }) {
  return (
    <>
      <p>You did “{shown}”. The next one would look like this.</p>
      <dl className="pairs">
        {pairs.map(({ place, column, how, example }, index) => <div key={index}><dt>{place}</dt><dd>{example || "Empty"}<small>from {column}{how && `, ${how}`}</small></dd></div>)}
        {same.map(({ place, value }, index) => <div key={`same-${index}`}><dt>{place}</dt><dd>{value || "Empty"}<small>the same for every row</small></dd></div>)}
      </dl>
      <p>{presses.length > 0 && `Then it presses ${presses.map((press) => `“${press}”`).join(", ")}. `}{unused.length > 0 && `Not used from your list: ${unused.join(", ")}.`}</p>
      {left.length > 0 && <div className="left-over"><b>{plural(left.length, "row")} left for you</b><ul>{left.map(({ label, why }, index) => <li key={index}>{label}: {why}</li>)}</ul></div>}
      <WholeList {...list} />
      <div className="choices">
        <button className="btn yes" type="button" disabled={count === 0} onClick={() => void show.start()}>Type the other {count}</button>
        <button className="btn" type="button" onClick={show.again}>Show it again</button>
      </div>
    </>
  );
}

const TITLES = { reading: "Reading your list", watching: "Do one row yourself", review: "Is this right?" };
export function ShowOnceCard({ show }: { show: ShowOnce }) {
  const { phase } = show;
  if (phase.name === "idle") return null;
  return (
    <article className="job show-once" aria-label={TITLES[phase.name]}>
      <header><h2>{TITLES[phase.name]}</h2><button className="round small" type="button" onClick={show.cancel} aria-label="Put the list away" title="Put the list away"><X size={16} strokeWidth={1.75} /></button></header>
      {phase.name === "reading" && <p className="reading"><LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-hidden="true" />{phase.isPaper ? "Sarvam is reading the page. This can take half a minute." : "It stays on this laptop."}</p>}
      {phase.name === "watching" && <Watching show={show} list={phase.list} isLearning={phase.isLearning} />}
      {phase.name === "review" && <Checking show={show} list={phase.list} review={phase.review} />}
    </article>
  );
}
