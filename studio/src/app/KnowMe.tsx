import { ArrowUp, Mic as MicIcon, Plus, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { loadDetails, post } from "../shared/agent";
import { Listening } from "../shared/Composer";
import type { Detail, Settings } from "../shared/types";
import { useMic } from "../shared/useMic";
import type { Act } from "./App";

type Row = Detail & { key: string };
const rowOf = (detail: Detail): Row => ({ ...detail, key: crypto.randomUUID() });
/** Kitefall asked for it and they didn't say. A fact it picked up always has their words, and clearing one just forgets it. */
const isUnsaid = ({ words, at }: Pick<Detail, "words" | "at">) => Boolean(at) && !words;
const blank = (label = "") => rowOf({ label, value: "" });
/** A quote is worth its line only if it tells more than the answer does. */
const saysMore = (words: string, value: string) => words.length > value.length + 6;
/** What nearly every form asks for. */
const USUAL = ["Full name", "Email", "Phone", "Address", "College or company"];

function Tell({ onTold, say }: { onTold: () => void; say: (text: string) => void }) {
  const [text, setText] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [told, setTold] = useState<string[] | null>(null);
  async function tell(about: string) {
    if (!about.trim() || isReading) return;
    setIsReading(true);
    try {
      const { facts, noted } = await post<{ facts: string[]; noted: string[] }>("/api/about", { text: about });
      setTold([...facts, ...noted]);
      setText("");
      onTold();
    } catch (cause) { setText(about); say((cause as Error).message); }
    setIsReading(false);
  }
  const mic = useMic({ onHeard: tell, onProblem: say });
  if (mic.phase === "listening") return <div className="composer"><Listening mic={mic} /></div>;
  return (
    <div className="tell">
      {mic.phase === "reading" || isReading ? <div className="composer" role="status"><span className="busy">{isReading ? "Noting it down…" : "Listening back to what you said…"}</span></div> : (
        <form className="composer" data-tools="true" onSubmit={(event) => { event.preventDefault(); void tell(text); }}>
          <textarea rows={3} value={text} onChange={(event) => setText(event.target.value)} aria-label="Tell Kitefall about yourself" maxLength={6000} placeholder="I’m in my third year of computer science. My HOD is Dr. Mehta, and Mr Shah is my landlord" />
          <div className="bar"><span className="ways">{text.trim()
            ? <button className="round solid" type="submit" aria-label="Tell Kitefall"><ArrowUp size={18} strokeWidth={1.75} /></button>
            : <button className="round solid" type="button" onClick={() => void mic.start().catch(() => say("The microphone is blocked. Allow it next to the address, or write instead."))} aria-label="Talk about yourself"><MicIcon size={18} strokeWidth={1.75} /></button>}</span></div>
        </form>
      )}
      <p className="muted" role="status">{told && (told.length > 0 ? `Remembered: ${told.join(", ")}` : "Nothing new in that. Try who you are, who your people are, or what you use.")}</p>
    </div>
  );
}

type Props = { settings: Settings | null; act: Act; say: (text: string) => void };
/** What Kitefall knows about the user and the people around them, so that no job has to ask for it. */
export function KnowMe({ settings, act, say }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const load = useCallback(() => { loadDetails().then((list) => setRows(list.length > 0 ? list.map(rowOf) : USUAL.map((label) => blank(label))), (cause: Error) => say(cause.message)); }, [say]);
  useEffect(load, [load]);
  const change = (key: string, update: Partial<Detail>) => setRows((old) => old?.map((item) => (item.key === key ? { ...item, ...update } : item)) ?? null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const details = (rows ?? []).filter((row) => row.label.trim() && (row.value.trim() || isUnsaid(row))).map(({ key: _, ...detail }) => detail);
    await post("/api/details", { details }).then(() => say("Saved on this laptop."), (cause: Error) => say(cause.message));
  }
  const listOf = (shown: readonly Row[]) => (
    <ul className="details">{shown.map(({ key, label, value, words, at }) => (
      <li key={key}>
        <input value={label} onChange={(event) => change(key, { label: event.target.value })} aria-label="What it is" placeholder="Roll number" maxLength={60} />
        <input value={value} onChange={(event) => change(key, { value: event.target.value })} aria-label={label || "Answer"} placeholder={isUnsaid({ words, at }) ? "Asked once, you didn’t say" : "Not filled in"} maxLength={500} />
        <button className="round" type="button" onClick={() => setRows((old) => old?.filter((item) => item.key !== key) ?? null)} aria-label={`Remove ${label || "this row"}`}><X size={16} strokeWidth={1.75} /></button>
        {words && saysMore(words, value) && <p className="muted">You said: “{words}”</p>}
      </li>
    ))}</ul>
  );
  const [mine, people] = [rows?.filter(({ person }) => !person) ?? [], rows?.filter(({ person }) => person) ?? []];

  return (
    <>
      <section className="setting">
        <div>
          <h2>Tell it about yourself</h2>
          <p>Talk or write for a minute, in any language: who you are, who your people are, what you use. Kitefall also picks this up from the tasks you send, and from your answers.</p>
        </div>
        <Tell onTold={load} say={say} />
      </section>
      <section className="setting">
        <div>
          <h2>What it knows</h2>
          <p>Every job starts with this, so letters come out complete and nobody asks you twice. Phone, email, address and long numbers go to Sarvam only when a job needs them. Passwords, cards and ID numbers are never kept.</p>
          {settings && <div className="buttons"><button className="btn" type="button" onClick={() => void act("/api/settings", { isRemembering: !settings.isRemembering })}>{settings.isRemembering ? "Stop picking up new things" : "Pick up new things again"}</button></div>}
        </div>
        {rows && (
          <form className="facts" onSubmit={(event) => void save(event)}>
            {listOf(mine)}
            {people.length > 0 && <><h3>Your people</h3>{listOf(people)}</>}
            <div className="buttons"><button className="btn dark" type="submit">Save changes</button><button className="btn" type="button" onClick={() => setRows([...rows, blank()])}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Add another</button></div>
          </form>
        )}
      </section>
      {settings && <Writing key={settings.writing} writing={settings.writing} act={act} />}
    </>
  );
}

function Writing({ writing, act }: { writing: string; act: Act }) {
  const [text, setText] = useState(writing);
  return (
    <section className="setting">
      <div>
        <h2>How you write</h2>
        <p>Paste an email or a long message you wrote yourself. What Kitefall writes in your name will sound like that.</p>
      </div>
      <form className="writing" onSubmit={(event) => { event.preventDefault(); void act("/api/settings", { writing: text }); }}>
        <textarea className="field" rows={5} value={text} onChange={(event) => setText(event.target.value)} aria-label="Something you wrote" maxLength={2000} placeholder="Hi sir, quick one. Can we move the lab to Friday? Two of us have a match on Thursday. Thanks, Asha" />
        <div className="buttons"><button className="btn dark" type="submit" disabled={text.trim() === writing}>{writing && !text.trim() ? "Forget it" : "Write like this"}</button></div>
      </form>
    </section>
  );
}
