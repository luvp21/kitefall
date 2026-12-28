"use client";
import "@astryxdesign/core/astryx.css";
import "./kitefall-site.css";
import { Button } from "@astryxdesign/core/Button";
import { Theme } from "@astryxdesign/core/theme";
import { Smartphone } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { EXAMPLES, VISIT_MINUTES } from "@/content/live";
import { PhoneCard } from "./PhoneCard";
import { Stage } from "./Stage";
import { kitefallSiteTheme } from "./kitefall-site";
import { type Live, useVisit } from "./useVisit";
import { isOver, labelOf, minutesUntil } from "./visit";
import css from "./live.module.css";

const MOST_LETTERS = 1000;

function useNow(isTicking: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    if (!isTicking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isTicking]);
  return now;
}

/** Nothing was started, or it is over, or it can't start. Each says what to do next. */
function Idle({ live: { phase }, onPick }: { live: Live; onPick: (say: string) => void }) {
  if (phase === "away") return (
    <div className={css.idle}><h2>The live version is closed right now</h2><p>Nothing you type here would arrive. You can still see it work, or install it on your laptop.</p><p className="actions"><Link className="btn" href="/showcase">See it work</Link><Link className="btn" href="/install">Install Kitefall</Link></p></div>
  );
  return (
    <div className={css.idle}>
      <h2>{phase === "ended" ? "Your visit is over, and everything in it is erased" : "Pick one, and watch it on the real website"}</h2>
      {phase === "ended" && <p>Start another whenever you like. On your own laptop it has no end.</p>}
      <ul>{EXAMPLES.map(({ say, short, back }) => <li key={say}><button type="button" onClick={() => onPick(say)} disabled={phase === "looking"}><b>{short}</b><span>{back}</span></button></li>)}</ul>
    </div>
  );
}

function VisitCard({ live, now }: { live: Live; now: number }) {
  const { visit } = live;
  return (
    <section className={css.visit} aria-labelledby="visit">
      <h2 id="visit">Yours alone, then erased</h2>
      <ul><li>Your own Chrome and folder on our server</li><li>No account, and it never asks for a password</li><li>{visit && now ? `Erased in ${minutesUntil(visit.endsAt, now)} min, or right now if you want` : `Erased after ${VISIT_MINUTES} minutes`}</li></ul>
      <p>{visit && <Button label="Erase everything now" variant="secondary" onClick={() => void live.erase()} />}<a href="#data">What happens to your data</a></p>
    </section>
  );
}

/** The live dashboard: a task goes in, its window opens underneath, and a phone can do the same. */
export function Desk() {
  const live = useVisit();
  const { phase, visit, trouble } = live;
  const [text, setText] = useState("");
  const [isGiving, setIsGiving] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const jobs = visit?.jobs ?? [];
  const job = jobs.find(({ id }) => id === picked) ?? jobs.at(-1);
  const now = useNow(Boolean(visit));
  const newest = jobs.at(-1)?.id;
  // A new job comes to the front, also one that was sent from the phone.
  useEffect(() => setPicked(null), [newest]);

  async function give(say: string) {
    if (!say.trim() || isGiving) return;
    setIsGiving(true);
    if (await live.give(say.trim())) setText("");
    setIsGiving(false);
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void give(text); };
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void give(text); } };
  const isShut = phase === "away" || phase === "looking" || visit?.tasksLeft === 0;

  return (
    <Theme theme={kitefallSiteTheme} mode="light">
      <div className={css.desk}>
        <div className={css.main}>
          <form className={css.composer} onSubmit={submit}>
            <textarea ref={box} rows={2} value={text} maxLength={MOST_LETTERS} onChange={({ target }) => setText(target.value)} onKeyDown={onKeyDown} disabled={phase === "away"} aria-label="What have you been putting off?" placeholder="Say it like a note to yourself, in any language" />
            <div><span>{visit ? visit.tasksLeft === 0 ? "That was the last task of this visit" : `${visit.tasksLeft} ${visit.tasksLeft === 1 ? "task" : "tasks"} left in this visit` : "No account needed"}</span><Button label="Do it" type="submit" variant="primary" size="lg" isLoading={isGiving} isDisabled={isShut || !text.trim()} /></div>
          </form>
          {trouble && phase !== "away" && <p className={css.trouble} role="alert">{trouble.text}{trouble.freeAt && ` The next one is free in ${minutesUntil(trouble.freeAt, now || Date.now())} min at the latest.`}</p>}
          {jobs.length > 0 && <ul className={css.line} aria-label="Your tasks">{jobs.map((one) => (
            <li key={one.id} data-over={isOver(one) || undefined}><button type="button" aria-pressed={one.id === job?.id} onClick={() => setPicked(one.id)}>{one.isFromPhone && <Smartphone size={16} strokeWidth={1.75} aria-label="From your phone" />}<b>{one.title}</b><span>{labelOf(one)}</span></button></li>
          ))}</ul>}
          {job ? <Stage key={job.id} job={job} live={live} now={now} /> : <Idle live={live} onPick={(say) => { setText(say); box.current?.focus(); void give(say); }} />}
        </div>
        <aside className={css.rail}><PhoneCard live={live} /><VisitCard live={live} now={now} /></aside>
      </div>
    </Theme>
  );
}
