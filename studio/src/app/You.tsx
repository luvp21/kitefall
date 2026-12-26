import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Plus, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { loadDetails, post } from "../shared/agent";
import type { Detail, Health, Settings } from "../shared/types";
import type { Act } from "./App";
import { Machine } from "./Machine";
import { Memory } from "./Memory";
import type { Look } from "./useLook";

type Row = Detail & { key: string };
const row = (label = "", value = ""): Row => ({ key: crypto.randomUUID(), label, value });
const USUAL = ["Full name", "Email", "Phone", "Address", "College or company"];

type Props = { settings: Settings | null; health: Health | null; act: Act; say: (text: string) => void; look: Look; setLook: (look: Look) => void };
/** What forms always ask for, when Kitefall should come back about what is left, and how it looks. */
export function You({ settings, health, act, say, look, setLook }: Props) {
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
      <h1>You</h1>
      <section className="setting">
        <div>
          <h2>Say it once, not on every form</h2>
          <p>Kitefall fills forms and writes letters with these. They stay on this laptop until a job needs them, and go to Sarvam only for that job. Leave out passwords, cards and ID numbers.</p>
        </div>
        {rows && (
          <form onSubmit={(event) => void save(event)}>
            <ul className="details">{rows.map(({ key, label, value }) => (
              <li key={key}>
                <input value={label} onChange={(event) => change(key, { label: event.target.value })} aria-label="What it is" placeholder="Roll number" maxLength={60} />
                <input value={value} onChange={(event) => change(key, { value: event.target.value })} aria-label={label || "Answer"} placeholder="Not filled in" maxLength={500} />
                <button className="round" type="button" onClick={() => setRows(rows.filter((item) => item.key !== key))} aria-label={`Remove ${label || "this row"}`}><X size={16} strokeWidth={1.75} /></button>
              </li>
            ))}</ul>
            <div className="buttons"><button className="btn dark" type="submit">Save</button><button className="btn" type="button" onClick={() => setRows([...rows, row()])}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Add another</button></div>
          </form>
        )}
      </section>
      <Memory act={act} say={say} />
      {settings && (
        <section className="setting">
          <div>
            <h2>Daily check-in</h2>
            <p>If something small is still left for you, Kitefall brings it up at this time, out loud and on your phone if it is connected. When nothing is left, it stays quiet.</p>
          </div>
          <div className="buttons">
            <input className="field num" type="time" value={settings.checkInAt} onChange={({ target }) => { if (target.value) void act("/api/settings", { checkInAt: target.value }); }} aria-label="Check-in time" />
            {settings.checkInAt ? <button className="btn" type="button" onClick={() => void act("/api/settings", { checkInAt: "" })}>Turn off</button> : <span className="muted">Off. Pick a time to turn it on.</span>}
          </div>
        </section>
      )}
      <section className="setting">
        <div><h2>Look</h2><p>Kept in this browser.</p></div>
        <div className="buttons">
          <SegmentedControl label="Look" value={look} onChange={(value) => setLook(value as Look)}>
            <SegmentedControlItem value="system" label="Same as laptop" /><SegmentedControlItem value="light" label="Light" /><SegmentedControlItem value="dark" label="Dark" />
          </SegmentedControl>
        </div>
      </section>
      <section className="setting">
        <div><h2>This laptop</h2><p>How hard it is working right now, with every job and window of Kitefall in it.</p></div>
        <Machine health={health} />
      </section>
    </main>
  );
}
