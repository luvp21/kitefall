import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import type { Health, Settings } from "../shared/types";
import type { Act } from "./App";
import { KnowMe } from "./KnowMe";
import { Machine } from "./Machine";
import { Memory } from "./Memory";
import type { Look } from "./useLook";

type Props = { settings: Settings | null; health: Health | null; act: Act; say: (text: string) => void; look: Look; setLook: (look: Look) => void };
/** What Kitefall knows and learned, when Kitefall should come back about what is left, and how it looks. */
export function You({ settings, health, act, say, look, setLook }: Props) {
  return (
    <main className="page you">
      <h1>You</h1>
      <KnowMe settings={settings} act={act} say={say} />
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
