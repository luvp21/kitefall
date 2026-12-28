import { useCallback, useEffect, useRef, useState } from "react";
import type { Arrival } from "../../../agent/src/arrival";
import type { Cut } from "../../../agent/src/sky";
import type { Detail, Given, Health, Later, Learned, Lift, Order, Ring, Settings, Tandem, Task } from "./types";

const RECONNECT_MS = 1500;
const SAID_LASTS_MS = 12_000;
const PICTURE_EVERY_MS = 700;
const BASE = location.protocol === "chrome-extension:" ? "http://127.0.0.1:4747" : "";
const OFFLINE = "Kitefall isn’t running on this laptop. Start it, then try again.";

export async function post<T>(path: string, body: unknown, type = "application/json"): Promise<T> {
  const isJson = type === "application/json";
  const response = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": type }, body: isJson ? JSON.stringify(body) : body as Blob })
    .catch(() => { throw new Error(OFFLINE); });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data as T;
}
/** Puts a file in the work folder. Returns where it is there. */
export async function sendFile(file: File): Promise<string> {
  const response = await fetch(`${BASE}/api/file`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file })
    .catch(() => { throw new Error(OFFLINE); });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.file;
}
/** What to tell the user after handing something over, or null if the board already shows it. */
export function noteAfter(text: string, { added, later, passedOn, noted, facts, unseen, kept, unclear, isLift, listed }: Given): string | null {
  if (isLift) return null;
  // The phone has room for one line for each thing, and this is one line.
  const list = listed?.replace(/:\n• /g, ": ").replace(/\n• /g, ", ").replace(/([.:])?\n+/g, (_, end: string | undefined) => `${end ?? "."} `);
  const notes = [list, facts.length > 0 && `Remembered: ${facts.join(", ")}`, noted.length > 0 && `From now on: ${noted.join(", ")}`, passedOn.length > 0 && `Passed on to: ${passedOn.join(", ")}`, later.length > 0 && `Saved for later: ${later.join(", ")}`, unseen.length > 0 && `Kitefall can’t notice when you open ${unseen.join(" or ")}. Give it a time or a website instead`, kept.length > 0 && `On your list, as only you can do it: ${kept.join(", ")}`, unclear.length > 0 && `Not sure what to do with “${unclear.join("”, “")}”, so it is on your list. Say a little more and Kitefall starts`].filter(Boolean);
  if (notes.length > 0) return notes.join(". ");
  return added > 0 ? null : text ? `No job in “${text}”. Say what you want done.` : "Say what you want done with it.";
}
/** Chrome saves it where the user keeps their downloads. */
export const fileAddress = (id: string, file: string) => `${BASE}/api/made?id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}`;
export const pageAddress = (id: string, number: number, at: number) => `${BASE}/api/page?id=${id}&n=${number}&at=${at}`;
/** Whether a message was taken in, so the box can be emptied. */
export const isTaken = ({ added, later, passedOn, kept, unclear, isLift, listed }: Given) => isLift || Boolean(listed) || [later, passedOn, kept, unclear].some(({ length }) => length > 0) || added > 0;
export async function loadTask(id: string): Promise<Task> {
  const response = await fetch(`${BASE}/api/task?id=${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error("That task isn’t here any more.");
  return response.json();
}

export async function loadDetails(): Promise<Detail[]> {
  const response = await fetch(`${BASE}/api/details`);
  if (!response.ok) throw new Error("Your details could not be loaded.");
  return response.json();
}

export async function loadLearned(): Promise<Learned> {
  const response = await fetch(`${BASE}/api/learned`);
  if (!response.ok) throw new Error("What Kitefall learned could not be loaded.");
  return response.json();
}

type Listener = { panel?: string; onTasks: (tasks: Task[]) => void; onHealth?: (health: Health) => void; onSettings?: (settings: Settings) => void; onSaid?: (line: string) => void; onLater?: (later: Later[]) => void; onTandem?: (tandem: Tandem | null) => void; onLift?: (sitting: Lift | null) => void; onRing?: (ring: Ring | null) => void; onCut?: (cut: Cut) => void; onArrival?: (arrival: Arrival | null) => void; onOrder?: (order: Order) => void; onOnline: (isOnline: boolean) => void };

/** Stays connected to the agent, and connects again by itself if it was restarted. Returns a way to stop. */
function connect({ panel, onTasks, onHealth, onSettings, onSaid, onLater, onTandem, onLift, onRing, onCut, onArrival, onOrder, onOnline }: Listener): () => void {
  let events: EventSource | null = null;
  let timer = 0;
  let isStopped = false;
  const again = () => { if (isStopped) return; onOnline(false); timer = window.setTimeout(() => void open(), RECONNECT_MS); };
  async function open() {
    const ticket = panel ? await post<{ ticket: string }>("/api/panel", { panel }).then((data) => data.ticket, () => null) : "";
    if (isStopped) return;
    if (ticket === null) { again(); return; }
    events = new EventSource(`${BASE}/api/events${ticket ? `?ticket=${ticket}` : ""}`);
    events.addEventListener("open", () => onOnline(true));
    events.addEventListener("error", () => { events?.close(); again(); });
    events.addEventListener("tasks", ({ data }) => onTasks(JSON.parse(data)));
    events.addEventListener("machine", ({ data }) => onHealth?.(JSON.parse(data)));
    events.addEventListener("settings", ({ data }) => onSettings?.(JSON.parse(data)));
    events.addEventListener("said", ({ data }) => onSaid?.(JSON.parse(data).line));
    events.addEventListener("later", ({ data }) => onLater?.(JSON.parse(data)));
    events.addEventListener("tandem", ({ data }) => onTandem?.(JSON.parse(data)));
    events.addEventListener("lift", ({ data }) => onLift?.(JSON.parse(data)));
    events.addEventListener("ring", ({ data }) => onRing?.(JSON.parse(data)));
    events.addEventListener("cut", ({ data }) => onCut?.(JSON.parse(data)));
    events.addEventListener("arrival", ({ data }) => onArrival?.(JSON.parse(data)));
    events.addEventListener("order", ({ data }) => onOrder?.(JSON.parse(data)));
  }
  void open();
  return () => { isStopped = true; clearTimeout(timer); events?.close(); };
}

export function useAgent({ panel, onOrder }: { panel?: string; onOrder?: (order: Order) => void } = {}) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [later, setLater] = useState<Later[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [tandem, setTandem] = useState<Tandem | null>(null);
  const [lift, setLift] = useState<Lift | null>(null);
  const [ring, setRing] = useState<Ring | null>(null);
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const [cuts, setCuts] = useState<readonly Cut[]>([]);
  const nextCut = useCallback(() => setCuts(([, ...rest]) => rest), []);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const order = useRef(onOrder);
  order.current = onOrder;
  useEffect(() => connect({ panel, onTasks: setTasks, onHealth: setHealth, onSettings: setSettings, onSaid: setSaid, onLater: setLater, onTandem: setTandem, onLift: setLift, onRing: setRing, onArrival: setArrival, onCut: (cut) => setCuts((old) => [...old, cut]), onOnline: setIsOnline, onOrder: (given) => order.current?.(given) }), [panel]);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), SAID_LASTS_MS);
    return () => clearTimeout(timer);
  }, [said]);
  return { tasks, later, health, settings, said, lift, ring, arrival, cut: cuts[0] ?? null, nextCut, tandem, isOnline };
}

/** The task's Chrome window: live while it works, and the last picture once it is over. */
export function useWindowPicture(id: string, isLive: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let timer = 0;
    let isGone = false;
    let shown: string | null = null;
    async function look() {
      const response = await fetch(`${BASE}/api/shot?id=${id}`).catch(() => null);
      const picture = response?.status === 200 ? await response.blob() : null;
      if (isGone) return;
      if (picture) {
        const old = shown;
        shown = URL.createObjectURL(picture);
        setUrl(shown);
        if (old) setTimeout(() => URL.revokeObjectURL(old), 500);
      }
      if (isLive) timer = window.setTimeout(() => void look(), PICTURE_EVERY_MS);
    }
    void look();
    return () => { isGone = true; clearTimeout(timer); if (shown) { const last = shown; setTimeout(() => URL.revokeObjectURL(last), 2000); } };
  }, [id, isLive]);
  return url;
}

/** Redraws once a second while something is being timed. */
export function useNow(isTicking: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!isTicking) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isTicking]);
  return now;
}
