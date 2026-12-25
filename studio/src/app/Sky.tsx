import { type FormEvent, useMemo, useState } from "react";
import { type Flying, type Kite as CutKite, flying, kitesOf, thisWeek } from "../../../agent/src/sky";
import { Kite } from "../shared/Kite";
import { longTime, putOff } from "../shared/format";
import type { Settings, Task } from "../shared/types";
import { Air, type Spot } from "./Air";
import type { Act } from "./App";
import { toneOf } from "./CutScene";
import type { Place } from "./usePlace";

const IN_THE_AIR = 6;
const SHOWN_CUT = 48;
const GOALS = [3, 5, 10];
/** Spread over the width, one high and one low, so the names have room. */
const spotsFor = (count: number): Spot[] => Array.from({ length: count }, (_, index) => ({ x: ((index + 0.5) / count) * 100, y: index % 2 ? 36 : 15 }));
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
        {[...kites].reverse().map((kite) => <Kite key={kite.id} id={kite.id} tone={toneOf(kite)} size={44} />)}
        {Array.from({ length: Math.max(0, left) }, (_, index) => <svg className="slot" key={index} width="44" height="53" viewBox="0 0 100 120" aria-hidden="true"><path d="M50 4 96 48 50 104 4 48Z" /></svg>)}
        <button className="btn" type="button" onClick={() => setIsChanging(true)}>Change</button>
      </div>
    </section>
  );
}

type Props = { tasks: Task[]; settings: Settings | null; place: Place; act: Act };
/** What still hangs over the user, what they cut loose, and how little it took. */
export function Sky({ tasks, settings, place, act }: Props) {
  const [isAll, setIsAll] = useState(false);
  const up = useMemo(() => flying(tasks), [tasks]);
  const cut = useMemo(() => kitesOf(tasks), [tasks]);
  const shown = up.slice(0, IN_THE_AIR);
  const hung = total(cut, ({ hungDays }) => hungDays);
  const yours = cut.filter(({ isYours }) => isYours);
  const minutes = total(yours, ({ yourMinutes }) => yourMinutes ?? 0);
  const worked = total(cut, ({ tookMs }) => tookMs);
  const comebacks = cut.filter(({ isComeback }) => isComeback).length;
  const easiest = up.find((kite) => kite.isYours && tasks.some((task) => task.id === kite.id && task.status === "done"));
  const start = (id: string) => void act("/api/lift", { order: "start", id }).then((isStarted) => { if (isStarted) place.go("/"); });
  const open = (id: string) => place.set("task", id);
  const label = ({ id, title, hungDays, isYours, minutes: least }: Flying) => (
    <button type="button" onClick={() => open(id)}>
      <b>{title}</b>
      <span>{[hungDays > 0 && `put off ${putOff(hungDays)}`, isYours ? least !== null && `${least} min left` : "Kitefall is on it"].filter(Boolean).join(", ") || "yours to do"}</span>
    </button>
  );
  return (
    <main className="page sky-page">
      <h1>{cut.length === 0 ? "Everything you put off is a kite. Cut one loose." : `${kitesWord(cut.length)} cut loose.${hung > 0 ? ` They hung over you for ${putOff(hung)} in all.` : ""}`}</h1>
      <p className="lead">{cut.length === 0 ? "The longer you’ve put it off, the bigger it gets. Finish it, and the string is cut." : `${worked > 0 ? `Kitefall worked ${longTime(worked)} on them. ` : ""}${minutes > 0 ? `Your own part was about ${longTime(minutes * 60_000)}.` : ""}`}</p>
      <section className="up" aria-label="Still hanging over you">
        {shown.length > 0 ? <Air kites={shown} spots={spotsFor(shown.length)} label={label} /> : <p className="clear">Clear sky. Nothing is hanging over you.</p>}
        {up.length > shown.length && <p className="more">and {up.length - shown.length} more behind them</p>}
        {easiest && <div className="easiest"><p><span>Easiest one to cut</span><b>{easiest.title}{easiest.minutes !== null && `, ${easiest.minutes} min`}</b></p><button className="btn yes" type="button" onClick={() => start(easiest.id)}>Get me started</button></div>}
      </section>
      {settings && <Week kites={thisWeek(cut)} settings={settings} act={act} />}
      {cut.length > 0 && (
        <section>
          <div className="tools"><h2>Yours to keep</h2><p className="legend">{yours.length > 0 && <span data-tone="yours">You cut {yours.length}</span>}{cut.length > yours.length && <span data-tone="ours">Kitefall cut {cut.length - yours.length}</span>}{comebacks > 0 && <span data-tone="gold">{comebacks === 1 ? "1 comeback" : `${comebacks} comebacks`}</span>}</p></div>
          <ul className="kept-kites">{cut.slice(0, isAll ? undefined : SHOWN_CUT).map((kite) => (
            <li key={kite.id}><button type="button" onClick={() => open(kite.id)}><Kite id={kite.id} tone={toneOf(kite)} size={64} /><b>{kite.title}</b><span>{kite.isComeback ? "Comeback" : kite.hungDays > 0 ? `Hung ${putOff(kite.hungDays)}` : new Date(kite.cutAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></button></li>
          ))}</ul>
          {!isAll && cut.length > SHOWN_CUT && <button className="btn" type="button" onClick={() => setIsAll(true)}>Show all {cut.length}</button>}
        </section>
      )}
    </main>
  );
}
