"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Visit } from "./visit";

const BASE = "/live";
const CLOSED = "The live version isn’t reachable right now.";
/** "away" means our server doesn't answer, "closed" that this person has no invitation, "new" that nothing was started yet, and "ended" that a visit was erased. */
export type Phase = "looking" | "away" | "closed" | "new" | "starting" | "on" | "ended";
export type Trouble = { text: string; freeAt?: number } | null;

class Refused extends Error {
  readonly freeAt: number | undefined;
  readonly status: number;
  constructor(status: number, why: string, freeAt?: number) { super(why); this.status = status; this.freeAt = freeAt; }
}
async function ask<T>(path: string, body?: object): Promise<T> {
  const answer = await fetch(BASE + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined).catch(() => { throw new Refused(0, CLOSED); });
  const said = await answer.json().catch(() => null) as (T & { error?: string; freeAt?: number }) | null;
  if (!answer.ok || !said) throw new Refused(answer.status, said?.error ?? CLOSED, said?.freeAt);
  return said;
}
export const shotAddress = (id: string, count: number) => `${BASE}/shot?id=${encodeURIComponent(id)}&n=${count}`;
export const fileAddress = (id: string, file: string) => `${BASE}/file?id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}`;

/** This visitor's own Kitefall on our server. It is only started once they ask for something. */
export function useVisit() {
  const [phase, setPhase] = useState<Phase>("looking");
  const [visit, setVisit] = useState<Visit | null>(null);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const events = useRef<EventSource | null>(null);

  const follow = useCallback((first: Visit) => {
    setVisit(first);
    setPhase("on");
    events.current?.close();
    const source = new EventSource(`${BASE}/events`);
    events.current = source;
    source.addEventListener("visit", ({ data }) => {
      const state = JSON.parse(data) as Visit | null;
      setVisit(state);
      if (!state) { source.close(); setPhase("ended"); }
    });
    // The browser connects again by itself, unless the visit is gone.
    source.addEventListener("error", () => { if (source.readyState === EventSource.CLOSED) { setVisit(null); setPhase("ended"); } });
  }, []);
  useEffect(() => {
    let isGone = false;
    const key = new URLSearchParams(window.location.search).get("key");
    async function look() {
      // A wrong key changes nothing: whoever was let in before still is.
      if (key) await ask("/enter", { key }).catch(() => undefined);
      const { visit: known, isOpen } = await ask<{ visit: Visit | null; isOpen: boolean }>("/state");
      if (isGone) return;
      if (known) follow(known); else setPhase(isOpen ? "new" : "closed");
    }
    look().catch(() => { if (!isGone) setPhase("away"); });
    return () => { isGone = true; events.current?.close(); };
  }, [follow]);

  /** Runs one request, and says in the page what went wrong. */
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    setTrouble(null);
    try { await work(); return true; }
    catch (cause) {
      const { message, freeAt, status } = cause as Refused;
      if (status === 410) { setVisit(null); setPhase("ended"); }
      setTrouble({ text: message, freeAt });
      return false;
    }
  };
  const begin = async () => {
    if (phase === "on") return;
    setPhase("starting");
    try { follow(await ask<Visit>("/visit", {})); }
    catch (cause) { const { status } = cause as Refused; setPhase(status === 0 ? "away" : status === 403 ? "closed" : "new"); throw cause; }
  };
  return {
    phase, visit, trouble,
    start: () => attempt(begin),
    give: (text: string) => attempt(async () => {
      await begin();
      const { added, later } = await ask<{ added: number; later: string[] }>("/task", { text });
      if (added === 0) setTrouble({ text: later.length > 0 ? "That one waits for its time, and a visit is too short for it. On your laptop it would come back by itself." : "There was no job in that. Say what you want done." });
    }),
    answer: (id: string, answer: string) => attempt(() => ask("/answer", { id, answer })),
    stop: (id: string) => attempt(() => ask("/stop", { id })),
    join: (email: string, wants: string) => attempt(() => ask("/waitlist", { email, wants })),
    erase: () => attempt(() => ask("/end", {})),
  };
}
export type Live = ReturnType<typeof useVisit>;
