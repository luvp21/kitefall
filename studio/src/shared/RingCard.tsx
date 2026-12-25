import { Bell, Check, Mic, X } from "lucide-react";
import qrcode from "qrcode-generator";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useNow } from "./agent";
import { clock, dueIn } from "./format";
import type { Ring } from "./types";

const SNOOZE = 10;
const QUIET_ZONE = 2;
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
type Props = { ring: Ring; act: (path: string, body: unknown) => unknown };

/** A code any phone camera can read. Scanning it opens the dialler with the number in it. */
function CallCode({ number }: { number: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(`tel:${number}`);
    code.make();
    const count = code.getModuleCount();
    const all = Array.from({ length: count * count }, (_, index) => [Math.floor(index / count), index % count] as const);
    return { size: count + QUIET_ZONE * 2, path: all.filter(([row, column]) => code.isDark(row, column)).map(([row, column]) => `M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`).join("") };
  }, [number]);
  return <svg className="code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Scan to call ${number}`} shapeRendering="crispEdges"><path d={path} /></svg>;
}

function NumberForm({ ring, act }: Props) {
  const [number, setNumber] = useState("");
  const save = (event: FormEvent) => { event.preventDefault(); if (number.trim()) act("/api/ring", { id: ring.id, number }); };
  return (
    <form onSubmit={save}>
      <input type="tel" value={number} onChange={(event) => setNumber(event.target.value)} aria-label={`${ring.person}’s phone number`} placeholder="Phone number" autoFocus />
      <button className="btn dark" type="submit">Save</button>
    </form>
  );
}

function Message({ ring, act }: Props) {
  const [text, setText] = useState(ring.message);
  useEffect(() => setText(ring.message), [ring.message]);
  const link = `https://wa.me/${ring.number?.slice(1) ?? ""}?text=${encodeURIComponent(text)}`;
  return (
    <>
      <textarea value={text} onChange={(event) => setText(event.target.value)} aria-label={`Message to ${ring.person}`} rows={2} placeholder="Write your message" />
      <div className="buttons">
        <a className="btn yes" href={link} target="_blank" rel="noreferrer">Open in WhatsApp</a>
        <button className="btn" type="button" onClick={() => act("/api/ring", { id: ring.id, kind: "done" })}>Sent it</button>
      </div>
    </>
  );
}

const headingOf = ({ mood, person, title }: Ring) => {
  if (mood === "calling") return `Call ${person}`;
  if (mood === "writing" || mood === "message") return `Message ${person}`;
  if (mood === "checking") return person ? `Did you talk to ${person}?` : `${title}: done?`;
  return person ? `Call ${person} now, or message?` : title;
};

/** A reminder that is due, with the next move ready to make. */
export function RingCard({ ring, act }: Props) {
  const { id, mood, person, title, at, number, isListening, moment, details, step, moves: [first] } = ring;
  const now = useNow(true);
  const pick = (kind: string, minutes?: number) => () => act("/api/ring", { id, kind, minutes });
  const left = at - now;
  const canScan = mood === "calling" && number;
  return (
    <section className="ring" data-mood={mood} aria-label="Reminder">
      <div className="side">{canScan ? <CallCode number={number} /> : moment ? <><Bell size={22} strokeWidth={1.5} aria-hidden="true" /><strong>{moment.kind === "site" ? `${moment.name} is open` : "Welcome back"}</strong></> : <><Bell size={22} strokeWidth={1.5} aria-hidden="true" /><b className="num">{left > 0 && mood === "asking" ? clock(left) : time.format(at)}</b><span>{left > 0 && mood === "asking" ? `to ${time.format(at)}` : left < 0 ? "was the time" : ""}</span></>}</div>
      <div className="words">
        <h2 role="status">{headingOf(ring)}</h2>
        {person && mood === "asking" && <p>{title}</p>}
        {step && mood === "asking" && <p>{dueIn(step.lastDate, now)}. {details}</p>}
        {first && !person && mood === "asking" && <p className="first"><b>{first.text}</b>The first step, about {first.minutes} min</p>}
        {canScan && <p>Scan with your phone and it dials <a href={`tel:${number}`}>{number}</a>.</p>}
        {mood === "calling" && !number && <><p>What’s {person}’s number? You only say it once.</p><NumberForm ring={ring} act={act} /></>}
        {mood === "writing" && <p>Writing it…</p>}
        {mood === "message" && <Message ring={ring} act={act} />}
        {isListening && <p className="hears"><Mic size={16} strokeWidth={1.75} aria-hidden="true" />Listening. Say it, or tap one.</p>}
        {mood === "asking" && person && <div className="buttons"><button className="btn yes" type="button" onClick={pick("call")}>Call now</button><button className="btn dark" type="button" onClick={pick("message")}>Message now</button><button className="btn" type="button" onClick={pick("later", SNOOZE)}>In {SNOOZE} min</button><button className="btn" type="button" onClick={pick("done")}>Already did</button></div>}
        {mood === "asking" && !person && <div className="buttons"><button className="btn yes" type="button" onClick={pick("going")}>{moment ? "Start now" : "Doing it now"}</button><button className="btn" type="button" onClick={pick("later", SNOOZE)}>In {SNOOZE} min</button><button className="btn" type="button" onClick={pick("done")}>Already did</button></div>}
        {mood === "calling" && <div className="buttons"><button className="btn dark" type="button" onClick={pick("done")}><Check size={16} strokeWidth={1.75} aria-hidden="true" />We talked</button><button className="btn" type="button" onClick={pick("message")}>No answer, message</button></div>}
        {mood === "checking" && <div className="buttons"><button className="btn yes" type="button" onClick={pick("done")}>Yes</button><button className="btn" type="button" onClick={pick("later", SNOOZE)}>Not yet, in {SNOOZE} min</button>{person && <button className="btn" type="button" onClick={pick("message")}>Message now</button>}</div>}
        <button className="round" type="button" onClick={pick("skip")} aria-label="Skip this reminder" title="Skip it this time"><X size={18} strokeWidth={1.75} /></button>
      </div>
    </section>
  );
}
