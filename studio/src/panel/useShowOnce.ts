import { useEffect, useRef, useState } from "react";
import { obey } from "../../../agent/extension/tab.js";
import { post, sendFile } from "../shared/agent";
import type { HandedTab } from "./useHandedTab";

export type ShownStep = { kind: "fill" | "choose" | "pick" | "tick" | "press" | "enter" | "private"; target: { label: string; name: string; role: string }; value: string; isUntouched: boolean };
export type List = { id: string; name: string; headers: string[]; rows: string[][]; left: number; sent: number };
export type Review = {
  pairs: { place: string; column: string; how: string; example: string }[]; same: { place: string; value: string }[]; presses: string[]; unused: string[];
  shown: string; left: { label: string; why: string }[]; count: number;
};
type Phase = { name: "idle" } | { name: "reading"; isPaper: boolean } | { name: "watching"; list: List; tab: HandedTab; isLearning: boolean } | { name: "review"; list: List; tab: HandedTab; review: Review };
type Heard = { step?: ShownStep; saw?: string; began?: boolean };

const PAPER = /\.(pdf|jpe?g|png|webp|tiff?|bmp)$/i;
const IDLE: Phase = { name: "idle" };
const isPress = ({ kind }: ShownStep) => kind === "press" || kind === "enter";
const order = ({ tabId, site }: HandedTab, name: string) => obey({ tabId, site, name, args: [] });

/** "Show it once": the user types one row of a list, and Kitefall works out how to type the others. */
export function useShowOnce({ tab, panel, say }: { tab: HandedTab | null; panel: string; say: (text: string | null) => void }) {
  const [phase, setPhase] = useState<Phase>(IDLE);
  const [steps, setSteps] = useState<readonly ShownStep[]>([]);
  /** What the page said, and after how many steps. */
  const saw = useRef<{ text: string; at: number }[]>([]);
  const time = useRef({ began: 0, last: 0 });
  const count = useRef(0);
  const watched = phase.name === "watching" ? phase.tab : null;

  function forget() {
    setSteps([]);
    saw.current = [];
    count.current = 0;
    time.current = { began: 0, last: 0 };
  }

  useEffect(() => {
    if (!watched) return;
    const watch = () => void order(watched, "watch").catch((cause: Error) => say(cause.message));
    const onHeard = ({ kitefall }: { kitefall?: Heard }, sender: chrome.runtime.MessageSender) => {
      if (!kitefall || sender.tab?.id !== watched.tabId || sender.id !== chrome.runtime.id) return;
      const at = Date.now();
      if (kitefall.began && time.current.began === 0) time.current = { began: at, last: at };
      if (kitefall.saw) saw.current = [...saw.current, { text: kitefall.saw, at: count.current }];
      if (!kitefall.step) return;
      const { step } = kitefall;
      count.current += 1;
      time.current = { began: time.current.began || at, last: at };
      setSteps((old) => [...old, step]);
    };
    // Every new page of the site starts without anybody watching.
    const onLoaded = (id: number, { status, url }: { status?: string; url?: string }) => {
      if (id !== watched.tabId) return;
      if (url && new URL(url).origin !== watched.site) leave();
      else if (status === "complete") watch();
    };
    // Looking something up in another tab is fine. Only closing this one, or taking it to another site, ends it.
    const onClosed = (id: number) => { if (id === watched.tabId) leave(); };
    const leave = () => { setPhase(IDLE); forget(); say("That page is gone, so the list was put away."); };
    chrome.runtime.onMessage.addListener(onHeard);
    chrome.tabs.onUpdated.addListener(onLoaded);
    chrome.tabs.onRemoved.addListener(onClosed);
    watch();
    return () => {
      chrome.runtime.onMessage.removeListener(onHeard);
      chrome.tabs.onUpdated.removeListener(onLoaded);
      chrome.tabs.onRemoved.removeListener(onClosed);
      void order(watched, "unwatch").catch(() => { /* The tab was closed, or shows another site now. */ });
    };
  }, [watched?.tabId, watched?.site]);

  async function begin(file: File) {
    if (!tab) return;
    say(null);
    forget();
    setPhase({ name: "reading", isPaper: PAPER.test(file.name) });
    try {
      const list = await post<List>("/api/list", { file: await sendFile(file), name: file.name.replace(/\.[^.]+$/, "").slice(0, 80) });
      setPhase({ name: "watching", list, tab, isLearning: false });
    } catch (cause) {
      setPhase(IDLE);
      say((cause as Error).message);
    }
  }

  async function finish() {
    if (phase.name !== "watching") return;
    const lastPress = steps.findLastIndex(isPress);
    setPhase({ ...phase, isLearning: true });
    try {
      const { path } = await order(phase.tab, "state") as { path: string };
      const review = await post<Review>("/api/shown", {
        id: phase.list.id, steps, path, tookMs: time.current.last - time.current.began, saw: saw.current.map(({ text, at }) => ({ text, isAfter: at > lastPress })),
      });
      setPhase({ name: "review", list: phase.list, tab: phase.tab, review });
    } catch (cause) {
      setPhase({ ...phase, isLearning: false });
      forget();
      say((cause as Error).message);
    }
  }

  async function start() {
    if (phase.name !== "review") return;
    try {
      await post("/api/rows", { id: phase.list.id, tab: { panel, ...phase.tab } });
      setPhase(IDLE);
      forget();
    } catch (cause) { say((cause as Error).message); }
  }

  return {
    phase, steps: steps.filter(({ isUntouched }) => !isUntouched), isSaved: steps.length > 0 && isPress(steps[steps.length - 1]), begin, finish, start,
    again() { if (phase.name !== "review") return; forget(); setPhase({ name: "watching", list: phase.list, tab: phase.tab, isLearning: false }); },
    cancel() { setPhase(IDLE); forget(); },
  };
}
export type ShowOnce = ReturnType<typeof useShowOnce>;
