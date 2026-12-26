import { Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Brand } from "../shared/Mark";
import { RingCard } from "../shared/RingCard";
import { hungOf } from "../../../agent/src/arrival";
import { untilNewYear } from "../../../agent/src/year";
import { post, useAgent } from "../shared/agent";
import { isActive } from "../shared/types";
import { CutScene } from "./CutScene";
import { List } from "./List";
import { Live } from "./Live";
import { Sky } from "./Sky";
import { TaskDetail } from "./TaskDetail";
import { Tasks } from "./Tasks";
import { You } from "./You";
import { usePlace } from "./usePlace";
import type { Look } from "./useLook";

const NOTE_LASTS_MS = 7000;

export function App({ look, setLook }: { look: Look; setLook: (look: Look) => void }) {
  const place = usePlace();
  const { tasks, later, health, settings, said, lift, ring, arrival, cut, nextCut, tandem, isOnline } = useAgent();
  const [note, setNote] = useState<string | null>(null);
  const say = useCallback((text: string | null) => setNote(text), []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_LASTS_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const act = (path: string, body: unknown) => post<{ ok: boolean }>(path, body).then(({ ok }) => ok, (cause: Error) => { say(cause.message); return false; });
  // While both work, questions wait for the break, so nothing asks for attention.
  const waiting = tandem?.phase === "focus" ? 0 : tasks?.filter(({ status }) => status === "waiting").length ?? 0;
  const isTasksPage = place.path === "/tasks";
  const isYouPage = place.path === "/you";
  const isSkyPage = place.path === "/sky";
  const isListPage = place.path === "/list";
  const isLivePage = !isTasksPage && !isYouPage && !isSkyPage && !isListPage;
  useEffect(() => { document.title = ring ? `Now: ${ring.title}` : waiting > 0 ? `(${waiting}) needs you · Kitefall` : isListPage ? "Start here · Kitefall" : isYouPage ? "You · Kitefall" : isSkyPage ? "Let go · Kitefall" : isTasksPage ? "Tasks · Kitefall" : "Kitefall"; }, [waiting, isTasksPage, isYouPage, isSkyPage, isListPage, ring?.title]);

  const link = (path: string, label: string, count = 0) => (
    <a href={path} aria-current={place.path === path ? "page" : undefined} onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); place.go(path); }}>
      {label}{count > 0 && <span className="count num" aria-label={`, ${count} need you`}>{count}</span>}
    </a>
  );
  const openId = place.get("task");
  const year = untilNewYear();
  // On the line they fall by themselves, so nothing else has to be said about them.
  const fallsOnLine = isLivePage && cut !== null && !cut.reached && arrival !== null && cut.kites.every(({ id }) => hungOf(arrival, tasks ?? []).some((hung) => hung.id === id));
  useEffect(() => { if (fallsOnLine) nextCut(); }, [fallsOnLine, nextCut]);
  return (
    <div className="app" data-page={isLivePage ? "live" : place.path.slice(1)}>
      <header className="top">
        <Brand />
        <nav aria-label="Main">{link("/", "Home", isLivePage ? 0 : waiting)}{link("/tasks", "Tasks")}{link("/sky", "Let go")}{link("/you", "You")}</nav>
        <div className="tail">
          {year && <span className="year-left num">{year.text}</span>}
          {settings && <button className="round" type="button" aria-pressed={settings.isVoiceOn} onClick={() => void act("/api/settings", { isVoiceOn: !settings.isVoiceOn })} aria-label="Say results out loud" title={settings.isVoiceOn ? "Kitefall says results out loud. Press to mute" : "Muted. Press to hear results"}>{settings.isVoiceOn ? <Volume2 size={18} strokeWidth={1.5} /> : <VolumeX size={18} strokeWidth={1.5} />}</button>}
        </div>
      </header>
      {health && !health.canRunCommands && (health.system === "mac"
        ? <p className="banner">macOS didn’t start Kitefall’s sandbox, so it can’t run commands or write files. Restart Kitefall to try again.</p>
        : <p className="banner">Ubuntu is blocking Kitefall’s sandbox, so it can’t run commands or write files yet. <a href="https://github.com/luvp21/bada-bhai/tree/main/agent#allow-the-sandbox-ubuntu-only" target="_blank" rel="noreferrer">See the one-time fix</a></p>)}
      {health?.isExtensionOld && <p className="banner">Your Chrome still runs an older Kitefall. Open the side panel there with Alt and B, and it updates itself.</p>}
      {ring && <RingCard key={ring.id} ring={ring} act={act} />}
      {isYouPage && <You settings={settings} health={health} act={act} say={say} look={look} setLook={setLook} />}
      {tasks && isSkyPage && <Sky tasks={tasks} settings={settings} place={place} act={act} say={say} />}
      {tasks && isListPage && <List task={tasks.find(({ id }) => id === place.get("id"))} place={place} act={act} say={say} />}
      {cut && !fallsOnLine && <CutScene key={cut.kites[0].id} cut={cut} onOver={nextCut} />}
      {tasks && (isTasksPage || isLivePage) && (isTasksPage ? <Tasks tasks={tasks} later={later} place={place} act={act} /> : <Live tasks={tasks} later={later} arrival={arrival} phone={health?.phone ?? null} said={said} lift={lift} tandem={tandem} say={say} act={act} onOpen={(id) => place.set("task", id)} onAll={() => place.go("/tasks")} />)}
      {tasks && <TaskDetail task={tasks.find(({ id }) => id === openId) ?? null} act={act} say={say} onClose={() => place.set("task", null)} />}
      <p className="toast" role="status" data-shown={Boolean(note) || isOnline === false}>{isOnline === false ? "Lost touch with Kitefall. Trying again…" : note}</p>
      <span className="sr" aria-live="polite">{tasks?.some(isActive) ? "" : "Nothing is running"}</span>
    </div>
  );
}
export type Act = (path: string, body: unknown) => Promise<boolean>;
