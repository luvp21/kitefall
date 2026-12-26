import { Switch } from "@astryxdesign/core/Switch";
import { LayoutGrid, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { obey } from "../../../agent/extension/tab.js";
import { useAttached } from "../shared/useAttached";
import { Composer } from "../shared/Composer";
import { CheckedLine, Helpers, Learned, PlanLine } from "../shared/Crew";
import { Downloads } from "../shared/Downloads";
import { RingCard } from "../shared/RingCard";
import { Mark } from "../shared/Mark";
import { ChecksView } from "../shared/Bench";
import { RowsView } from "../shared/Rows";
import { YourStep } from "../shared/YourStep";
import { noteAfter, post, useAgent, useNow, useWindowPicture } from "../shared/agent";
import { clock, timeTaken } from "../shared/format";
import { Ask, State, StepLine } from "../shared/parts";
import { type Given, type Order, type Task, isActive, isOver, linesOf, shownStatus } from "../shared/types";
import { headline } from "../../../agent/src/year";
import { useMic } from "../shared/useMic";
import { AddList, ShowOnceCard } from "./ShowOnce";
import { useHandedTab } from "./useHandedTab";
import { useMyChrome } from "./useMyChrome";
import { useNewest } from "./useNewest";
import { useShowOnce } from "./useShowOnce";
import { readyWords } from "../../../agent/src/left-to";

const BOARD = "http://127.0.0.1:4747/";
const TALK_IS_FRESH_MS = 4000;
const STEPS = 3;
const FINISHED = 5;

async function carryOut(order: Order) {
  const answer = await obey(order).then((value: unknown) => ({ value: value ?? null }), (cause: Error) => ({ problem: String(cause.message).slice(0, 300) }));
  await post("/api/tab", { id: order.id, ...answer });
}

function Job({ task, act }: { task: Task; act: (path: string, body: unknown) => Promise<boolean> }) {
  const picture = useWindowPicture(task.id, isActive(task));
  const now = useNow(isActive(task));
  const card = useRef<HTMLElement>(null);
  const isWaiting = task.status === "waiting";
  const isHelped = task.helpers?.some(({ state }) => state === "working");
  useEffect(() => { if (isWaiting) card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [isWaiting]);
  return (
    <article className="job" data-status={task.status} ref={card}>
      <header>
        <h2>{task.title}</h2>
        <State status={shownStatus(task)} ready={readyWords(task).long} time={task.startedAt ? clock(timeTaken(task, now)) : undefined} />
        {!isOver(task) && <button className="round small" type="button" onClick={() => act("/api/stop", { id: task.id })} aria-label={`Stop “${task.title}”`} title="Stop"><Square size={12} strokeWidth={1.75} fill="currentColor" /></button>}
      </header>
      {isOver(task) ? <><p>{task.result?.summary || (task.wasCutOff ? "Kitefall was closed in the middle of this one." : "You stopped this one.")}</p>{task.rows && <RowsView rows={task.rows} tookMs={timeTaken(task)} isBrief />}<CheckedLine check={task.check} /><Learned task={task} act={act} /><Downloads task={task} /><YourStep task={task} onTick={(isDone) => act("/api/step", { id: task.id, isDone })} /></> : (
        <>
          {task.plan && <PlanLine plan={task.plan} />}
          {picture && <img src={picture} alt="" />}
          {!picture && task.bench?.checks && <ChecksView checks={task.bench.checks} isBrief />}
          {task.rows ? <RowsView rows={task.rows} /> : isHelped && task.helpers ? <Helpers helpers={task.helpers} now={now} isBrief /> : <ol>{linesOf(task).slice(picture ? -1 : -STEPS).map((step) => <li key={step.at + step.text}><StepLine step={step} /></li>)}{task.steps.length === 0 && <li className="step">{task.status === "queued" ? "Starts when a place frees up." : "Reading the job…"}</li>}</ol>}
        </>
      )}
      {task.question && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => act("/api/answer", { id: task.id, answer })} />}
    </article>
  );
}

/** The panel is short, so a question comes first, and then the job on a page the user handed over. */
const urgencyOf = ({ status, tab }: Task) => (status === "waiting" ? 0 : tab ? 1 : 2);

export function Panel({ windowId }: { windowId: number }) {
  const panel = `window-${windowId}`;
  const { tasks, ring, isOnline } = useAgent({ panel, onOrder: (order) => void carryOut(order).catch((cause: Error) => setNote(cause.message)) });
  const { tab, isHanded, hand } = useHandedTab(windowId);
  const { isAllowed, allow } = useMyChrome();
  useNewest(isOnline === false || tasks?.every(isOver) === true);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const act = (path: string, body: unknown) => post<{ ok: boolean }>(path, body).then(({ ok }) => ok, (cause: Error) => { setNote(cause.message); return false; });

  const attached = useAttached(setNote);
  const show = useShowOnce({ tab, panel, say: setNote });

  async function give(text: string): Promise<boolean> {
    try {
      const given = await post<Given>("/api/tasks", { text, files: attached.files.flatMap(({ path }) => path ?? []), tab: isHanded && tab ? { panel, ...tab } : null });
      setNote(noteAfter(text, given));
      if (given.added + given.later.length + given.passedOn.length > 0) attached.clear();
      return given.added + given.later.length + given.passedOn.length > 0;
    } catch (cause) {
      setNote((cause as Error).message);
      return false;
    }
  }
  const mic = useMic({ onHeard: async (text) => { await give(text); }, onProblem: setNote });
  async function talk() {
    if (mic.isListening()) { mic.stop(); return; }
    // A side panel can't show Chrome's microphone question, so the first time it is asked in a tab.
    const { state } = await navigator.permissions.query({ name: "microphone" as PermissionName });
    if (state === "granted") { setNote(null); await mic.start().catch(() => setNote("No microphone was found. Another app may be using it.")); return; }
    await chrome.tabs.create({ url: chrome.runtime.getURL("app/mic.html") });
  }

  // Alt+Shift+B talks from any tab. Pressed again, it sends.
  const latestTalk = useRef(talk);
  latestTalk.current = talk;
  useEffect(() => {
    const isForUs = (request?: { windowId: number; at: number }) => request?.windowId === windowId && Date.now() - request.at < TALK_IS_FRESH_MS;
    const onChanged = ({ talk: request }: Record<string, chrome.storage.StorageChange>) => { if (isForUs(request?.newValue as { windowId: number; at: number })) void latestTalk.current(); };
    chrome.storage.session.onChanged.addListener(onChanged);
    void chrome.storage.session.get("talk").then(({ talk: request }) => { if (isForUs(request as { windowId: number; at: number })) void latestTalk.current(); });
    return () => chrome.storage.session.onChanged.removeListener(onChanged);
  }, [windowId]);

  const current = (tasks?.filter((task) => !isOver(task)) ?? []).toSorted((a, b) => urgencyOf(a) - urgencyOf(b));
  const finished = tasks?.filter(isOver).slice(-FINISHED).reverse() ?? [];
  return (
    <div className="panel">
      <header className="head"><span className="brand"><Mark size={20} />Kitefall</span><a className="round" href={BOARD} target="_blank" rel="noreferrer" aria-label="Open the full board" title="Open the full board"><LayoutGrid size={18} strokeWidth={1.5} /></a></header>
      {ring && <RingCard key={ring.id} ring={ring} act={act} />}
      <main>
        {isOnline === false && <section className="hello"><h1>Kitefall isn’t running</h1><p>Start it on this laptop and this panel connects by itself.</p></section>}
        {isOnline && <ShowOnceCard show={show} />}
        {isOnline && show.phase.name === "idle" && current.length + finished.length === 0 && <section className="hello"><h1>{headline()}</h1><p>Press <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>B</kbd> on any page and say it. Press again to send.</p></section>}
        {isOnline && current.map((task) => <Job key={task.id} task={task} act={act} />)}
        {isOnline && finished.length > 0 && <section className="finished" aria-label="Finished">{finished.map((task) => <Job key={task.id} task={task} act={act} />)}</section>}
      </main>
      <footer>
        {note && <p className="note" role="status">{note}</p>}
        <div className="hand" data-on={isAllowed}>
          <Switch label="Use my signed-in Chrome" labelPosition="start" labelSpacing="spread" width="100%" value={isAllowed} onChange={(isOn) => void allow(isOn)} description="Jobs open as tabs here, in one group" />
          {isAllowed && <p>Websites know you there. Another website, or anything final, still needs your yes.</p>}
        </div>
        <div className="hand" data-on={isHanded}>
          <Switch label="Work on this page" labelPosition="start" labelSpacing="spread" width="100%" value={isHanded} onChange={(isOn) => void hand(isOn)} isDisabled={!tab} description={tab ? new URL(tab.site).hostname : "Open a website to hand it over"} />
          {isHanded && <p>Kitefall can use this site as you, and sends its text to Sarvam. Keep this panel open.</p>}
          {isHanded && isOnline && <AddList show={show} />}
        </div>
        <Composer mic={mic} attached={attached} text={draft} setText={setDraft} onTalk={() => void talk()} onGive={give} placeholder={isHanded ? "What should it do here?" : "Hand something over"} />
      </footer>
    </div>
  );
}
