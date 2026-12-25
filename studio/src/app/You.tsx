import { Plus, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { loadDetails, post } from "../shared/agent";
import type { Detail, Settings } from "../shared/types";
import type { Act } from "./App";

type Row = Detail & { key: string };
const row = (label = "", value = ""): Row => ({ key: crypto.randomUUID(), label, value });
const USUAL = ["Full name", "Email", "Phone", "Address", "College or company"];

/** What forms always ask for, kept on this laptop, and when Kitefall should come back about what is left. */
export function You({ settings, act, say }: { settings: Settings | null; act: Act; say: (text: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { loadDetails().then((list) => setRows(list.length > 0 ? list.map(({ label, value }) => row(label, value)) : USUAL.map((label) => row(label))), (cause: Error) => say(cause.message)); }, [say]);
  const change = (key: string, update: Partial<Detail>) => setRows((old) => old?.map((item) => (item.key === key ? { ...item, ...update } : item)) ?? null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const details = (rows ?? []).filter(({ label, value }) => label.trim() && value.trim()).map(({ label, value }) => ({ label, value }));
    await post("/api/details", { details }).then(() => say("Saved on this laptop."), (cause: Error) => say(cause.message));
  }

  return (
    <main className="page you">
      <h1>Say it once, not on every form</h1>
      <p className="lead">Kitefall fills forms and writes letters with these. They stay on this laptop until a job needs them, and go to Sarvam only for that job. Leave out passwords, cards and ID numbers.</p>
      {rows && (
        <form onSubmit={(event) => void save(event)}>
          <ul className="details">{rows.map(({ key, label, value }) => (
            <li key={key}>
              <input value={label} onChange={(event) => change(key, { label: event.target.value })} aria-label="What it is" placeholder="Roll number" maxLength={60} />
              <input value={value} onChange={(event) => change(key, { value: event.target.value })} aria-label={label || "Answer"} maxLength={500} />
              <button className="round" type="button" onClick={() => setRows(rows.filter((item) => item.key !== key))} aria-label={`Remove ${label || "this row"}`}><X size={16} strokeWidth={1.75} /></button>
            </li>
          ))}</ul>
          <div className="buttons"><button className="btn" type="button" onClick={() => setRows([...rows, row()])}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Add another</button><button className="btn dark" type="submit">Save</button></div>
        </form>
      )}
      {settings && (
        <section>
          <h2>Daily check-in</h2>
          <p className="muted">If something small is still left for you, Kitefall brings it up at this time, out loud and on WhatsApp if you use it. When nothing is left, it stays quiet.</p>
          <div className="buttons">
            <input type="time" value={settings.checkInAt} onChange={({ target }) => { if (target.value) void act("/api/settings", { checkInAt: target.value }); }} aria-label="Check-in time" />
            {settings.checkInAt ? <button className="btn" type="button" onClick={() => void act("/api/settings", { checkInAt: "" })}>Turn off</button> : <span className="muted">Off. Pick a time to turn it on.</span>}
          </div>
        </section>
      )}
    </main>
  );
}
