import { Download } from "lucide-react";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { type Kite as CutKite, kitesOf, thisWeek } from "../../../agent/src/sky";
import { LET_GO } from "../../../agent/src/pitch";
import { Kite } from "../shared/Kite";
import { longTime, putOff } from "../shared/format";
import type { Settings, Task } from "../shared/types";
import type { Act } from "./App";
import { toneOf } from "./CutScene";
import { Poster } from "./Poster";
import { savePicture } from "./savePicture";
import type { Place } from "./usePlace";

const SHOWN_CUT = 48;
const MOST_SLOTS = 12;
const GOALS = [3, 5, 10];
const total = (kites: readonly CutKite[], read: (kite: CutKite) => number) => kites.reduce((sum, kite) => sum + read(kite), 0);
const kitesWord = (count: number) => `${count} ${count === 1 ? "kite" : "kites"}`;

function Week({ kites, settings, act }: { kites: CutKite[]; settings: Settings; act: Act }) {
  const { weekGoal, treat } = settings;
  const [isChanging, setIsChanging] = useState(false);
  const [wish, setWish] = useState(treat);
  const save = (update: Partial<Settings>) => void act("/api/settings", update);
  const onTreat = (event: FormEvent) => { event.preventDefault(); save({ treat: wish }); setIsChanging(false); };
  const left = weekGoal - kites.length;
  if (weekGoal === 0 || isChanging) {
    return (
      <section className="week">
        <h2>How many this week?</h2>
        <p className="muted">You pick the number, and what you get for it. If it doesn’t work out, nothing is lost.</p>
        <form onSubmit={onTreat}>
          <div className="buttons" role="group" aria-label="Goal for the week">{GOALS.map((goal) => <button className={goal === weekGoal ? "btn dark" : "btn"} type="button" key={goal} aria-pressed={goal === weekGoal} onClick={() => { save({ weekGoal: goal }); setIsChanging(true); }}>{goal} kites</button>)}{weekGoal > 0 && <button className="btn" type="button" onClick={() => { save({ weekGoal: 0 }); setIsChanging(false); }}>No goal</button>}</div>
          {weekGoal > 0 && <div className="buttons"><input className="field" value={wish} onChange={(event) => setWish(event.target.value)} aria-label="Your treat" placeholder="Then I get… biryani on Friday" maxLength={60} autoFocus /><button className="btn dark" type="submit">Save</button></div>}
        </form>
      </section>
    );
  }
  return (
    <section className="week">
      <h2>{left > 0 ? `${left} more this week${treat ? `, then: ${treat}` : ""}` : treat ? `You did it. Your treat: ${treat}` : `You did it: ${kitesWord(kites.length)} this week`}</h2>
      <div className="slots">
        {[...kites].reverse().slice(-MOST_SLOTS).map((kite) => <Kite key={kite.id} id={kite.id} tone={toneOf(kite)} size={44} />)}
        {Array.from({ length: Math.max(0, left) }, (_, index) => <svg className="slot" key={index} width="44" height="53" viewBox="0 0 100 120" aria-hidden="true"><path d="M50 4 96 48 50 104 4 48Z" /></svg>)}
        <button className="btn" type="button" onClick={() => setIsChanging(true)}>Change</button>
      </div>
    </section>
  );
}

type Props = { tasks: Task[]; settings: Settings | null; place: Place; act: Act; say: (text: string) => void };
/** What the user let go of, how long it hung over them, and how little it took. */
export function Sky({ tasks, settings, place, act, say }: Props) {
  const [isAll, setIsAll] = useState(false);
  const picture = useRef<SVGSVGElement>(null);
  const cut = useMemo(() => kitesOf(tasks), [tasks]);
  const hung = total(cut, ({ hungDays }) => hungDays);
  const yours = cut.filter(({ isYours }) => isYours);
  const minutes = total(yours, ({ yourMinutes }) => yourMinutes ?? 0);
  const worked = total(cut, ({ tookMs }) => tookMs);
  const comebacks = cut.filter(({ isComeback }) => isComeback).length;
  /** Only what is really known, for the page and for the picture. */
  const facts = [
    { name: "Hung over you", mine: "Hung over me for", value: hung > 0 ? putOff(hung) : "" },
    { name: "Kitefall worked", mine: "Kitefall worked", value: worked > 0 ? longTime(worked) : "" },
    { name: "Your part", mine: "My part was", value: minutes > 0 ? `about ${longTime(minutes * 60_000)}` : "" },
  ].filter(({ value }) => value);
  const save = () => { if (picture.current) void savePicture(picture.current, "let-go.png").then(() => say("Saved to your downloads."), () => say("The picture could not be saved. Try again.")); };
  if (cut.length === 0) {
    return (
      <main className="page sky-page none">
        <Kite id="first" tone="yours" size={96} />
        <h1>Nothing let go yet</h1>
        <p>Every job that is finished to its last step lands here, and the longer you had put it off the bigger it is.</p>
        <button className="btn yes" type="button" onClick={() => place.go("/")}>Hand something over</button>
      </main>
    );
  }
  return (
    <main className="page sky-page">
      <div className="let-go">
        <div>
          <h1>{cut.length} {cut.length === 1 ? "thing" : "things"} you {LET_GO}</h1>
          <dl>{facts.map(({ name, value }) => <div key={name}><dt>{name}</dt><dd className="num">{value}</dd></div>)}</dl>
          <div className="buttons"><button className="btn dark big" type="button" onClick={save}><Download size={18} strokeWidth={1.75} aria-hidden="true" />Save as a picture</button></div>
        </div>
        <Poster kites={cut} facts={facts.map(({ mine, value }) => `${mine} ${value}`)} picture={picture} />
      </div>
      {settings && <Week kites={thisWeek(cut)} settings={settings} act={act} />}
      <section>
        <div className="tools"><h2>All of them</h2><p className="legend">{yours.length > 0 && <span data-tone="yours">You cut {yours.length}</span>}{cut.length > yours.length && <span data-tone="ours">Kitefall cut {cut.length - yours.length}</span>}{comebacks > 0 && <span data-tone="gold">{comebacks === 1 ? "1 comeback" : `${comebacks} comebacks`}</span>}</p></div>
        <ul className="kept-kites">{cut.slice(0, isAll ? undefined : SHOWN_CUT).map((kite) => (
          <li key={kite.id}><button type="button" onClick={() => place.set("task", kite.id)}><Kite id={kite.id} tone={toneOf(kite)} size={64} /><b>{kite.title}</b><span>{kite.isComeback ? "Comeback" : kite.hungDays > 0 ? `Hung ${putOff(kite.hungDays)}` : new Date(kite.cutAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></button></li>
        ))}</ul>
        {!isAll && cut.length > SHOWN_CUT && <button className="btn" type="button" onClick={() => setIsAll(true)}>Show all {cut.length}</button>}
      </section>
    </main>
  );
}
