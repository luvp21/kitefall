import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { loadLearned } from "../shared/agent";
import { clock } from "../shared/format";
import type { Learned } from "../shared/types";
import type { Act } from "./App";

const titleOf = (name: string) => name.replace(/-/g, " ").replace(/^./, (first) => first.toUpperCase());
const timesUsed = ({ uses, firstSeconds, lastSeconds }: Learned["knowHow"][number]) =>
  uses === 0 ? `Not used yet. The first one took ${clock(firstSeconds * 1000)}` : `Used ${uses === 1 ? "once" : `${uses} times`}. The first job took ${clock(firstSeconds * 1000)}, the last ${clock(lastSeconds * 1000)}`;

/** Everything Kitefall picked up, in plain words, so the user can take any of it back. */
export function Memory({ act, say }: { act: Act; say: (text: string) => void }) {
  const [known, setKnown] = useState<Learned | null>(null);
  const load = useCallback(() => { loadLearned().then(setKnown, (cause: Error) => say(cause.message)); }, [say]);
  useEffect(load, [load]);
  const forget = (path: string, body: unknown) => void act(path, body).then(load);
  if (!known) return null;
  return (
    <>
      <section className="setting">
        <div>
          <h2>How you like things</h2>
          <p>Say “from now on, keep documents to one page” and every later job follows it. Kitefall learns this only from your own words, never from a website or a file.</p>
        </div>
        {known.ways.length === 0 ? <p className="muted">Nothing yet. When you correct a job, Kitefall asks whether to keep it.</p> : (
          <ul className="details known">{known.ways.map(({ id, text, words }) => (
            <li key={id}>
              <div><b>{text}</b><p className="muted">You said: “{words}”</p></div>
              <button className="round" type="button" onClick={() => forget("/api/forget-way", { id })} aria-label={`Forget “${text}”`}><X size={16} strokeWidth={1.75} /></button>
            </li>
          ))}</ul>
        )}
      </section>
      <section className="setting">
        <div>
          <h2>What it has learned to do</h2>
          <p>When a job with your own files passes its check, Kitefall writes down how it was done and keeps the script. The next one like it starts from there.</p>
        </div>
        {known.knowHow.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <ul className="details known">{known.knowHow.map((item) => (
            <li key={item.name}>
              <div><b>{titleOf(item.name)}</b><p>{item.description}</p><p className="muted num">{timesUsed(item)}</p></div>
              <button className="round" type="button" onClick={() => forget("/api/forget-know-how", { name: item.name })} aria-label={`Forget ${titleOf(item.name)}`}><X size={16} strokeWidth={1.75} /></button>
            </li>
          ))}</ul>
        )}
      </section>
    </>
  );
}
