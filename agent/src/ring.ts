import type { Language } from "./language.ts";
import type { Move } from "./lift.ts";
import type { Moment } from "./moments.ts";
import type { Heard } from "./ring-words.ts";
import type { Routine } from "./routines.ts";

const MINUTE = 60_000;
/** Without an answer it asks again at the time itself, then twice more. After that it waits on the user's list. */
const AGAIN_MS = [2 * MINUTE, 10 * MINUTE, 20 * MINUTE];
const DAY_MS = 24 * 60 * MINUTE;
const CHECK_BACK_MS = 10 * MINUTE;
export const SNOOZE_MINUTES = 10;

/** asking: now or later? calling: the number is ready to dial. message: the text is ready to send. checking: did it work out? */
export type Mood = "asking" | "calling" | "writing" | "message" | "checking";
export type Ring = { language: Language; id: string; title: string; details: string; person: string; at: number; mood: Mood; isListening: boolean; number: string | null; message: string; round: number; /** What just happened, if it waited for that and not for a time. */ moment: Moment | null; /** Set when it is the last step of a finished job. */ step: Routine["step"]; moves: Move[]; /** How long it has been put off by now. */ putOffDays: number };
type Options = {
  /** Shows and says the question wherever the user is. */
  ask: (ring: Ring) => void;
  /** Takes the question off the screen again. */
  quiet: () => void;
  numberOf: (person: string) => string | null; write: (ring: Ring) => Promise<string>;
  /** They start now, one small step at a time. */
  begin: (ring: Ring) => void;
  /** Kitefall does it instead. */
  handOver: (ring: Ring) => void;
  /** Nobody answered, so it goes on the list of things left for them. */
  leave: (ring: Ring) => void;
  settle: (id: string) => void;
  /** They did it. */
  onDone: (ring: Ring) => void; onChange: (ring: Ring | null) => void; now?: () => number;
};
type Waiting = { ring: Ring; until: number };

/** Speaks up for reminders one at a time, helps with the next move, and comes back until each one is dealt with. */
export function createRinger({ ask, quiet, numberOf, write, begin, handOver, leave, settle, onDone, onChange, now = Date.now }: Options) {
  let ring: Ring | null = null;
  let nextLook = Infinity;
  let line: readonly Ring[] = [];
  let resting: readonly Waiting[] = [];

  function show(update: Ring | null) { ring = update; onChange(ring); }
  function open(next: Ring) {
    nextLook = now() + (next.mood === "checking" ? CHECK_BACK_MS : AGAIN_MS[next.round] ?? CHECK_BACK_MS);
    show(next);
    ask(next);
  }
  /** Closes the one on screen and brings up whoever is next in line. */
  function close() {
    quiet();
    nextLook = Infinity;
    show(null);
    const [next, ...rest] = line;
    line = rest;
    if (next) open(next);
  }
  const queue = (next: Ring) => { if (ring) line = [...line, next]; else open(next); };
  /** Yesterday's question about the same thing may still be open, as the laptop was closed since then. */
  function queueNew(next: Ring) {
    line = line.filter(({ id }) => id !== next.id);
    resting = resting.filter(({ ring: { id } }) => id !== next.id);
    if (ring?.id === next.id) open(next);
    else queue(next);
  }
  function rest(minutes: number, mood: Mood) {
    if (!ring) return;
    resting = [...resting, { ring: { ...ring, mood, round: 0, isListening: false }, until: now() + minutes * MINUTE }];
    close();
  }
  function noAnswer() {
    if (!ring) return;
    if (ring.mood === "asking" && ring.round + 1 < AGAIN_MS.length) { open({ ...ring, round: ring.round + 1 }); return; }
    leave(ring);
    settle(ring.id);
    close();
  }
  async function toMessage() {
    if (!ring) return;
    const { id } = ring;
    quiet();
    nextLook = Infinity;
    show({ ...ring, mood: "writing" });
    const message = await write(ring).catch((cause) => { console.error("The message could not be written:", cause); return ""; });
    if (ring?.id !== id || ring.mood !== "writing") return;
    nextLook = now() + CHECK_BACK_MS;
    show({ ...ring, mood: "message", message, number: numberOf(ring.person) });
  }

  return {
    get: () => ring,
    add({ id, title, details, reminder, language, moment, step, moves, putOffDays, addedAt }: Routine, at: number) {
      const waited = addedAt > 0 ? Math.max(0, Math.floor((now() - addedAt) / DAY_MS)) : 0;
      queueNew({ id, language, title, details, person: reminder?.person ?? "", at, mood: "asking", isListening: false, number: null, message: "", round: 0, moment, step, moves, putOffDays: putOffDays > 0 || moment ? putOffDays + waited : 0 });
    },
    /** What the user picked, by button, voice, pop-up or phone. Returns false if nothing is being asked. */
    async answer({ kind, minutes = SNOOZE_MINUTES }: Heard): Promise<boolean> {
      if (!ring) return false;
      if (kind === "call" && ring.person) {
        quiet();
        nextLook = now() + CHECK_BACK_MS;
        show({ ...ring, mood: "calling", number: numberOf(ring.person) });
      } else if (kind === "message" && ring.person) await toMessage();
      else if (kind === "later") rest(minutes, "asking");
      else if (kind === "going" && ring.moment && !ring.person) { const started = ring; settle(ring.id); close(); begin(started); }
      else if (kind === "going") rest(CHECK_BACK_MS / MINUTE, "checking");
      else if (kind === "do_it") { handOver(ring); settle(ring.id); close(); }
      else if (kind === "done" || kind === "skip") {
        const { id } = ring;
        if (kind === "done") onDone(ring);
        settle(id);
        // Ticking its step may have closed it already, and brought up the next one.
        if ((ring as Ring | null)?.id === id) close();
      }
      else return false;
      return true;
    },
    /** The number was just saved, or changed. */
    renumber() { if (ring) show({ ...ring, number: numberOf(ring.person) }); },
    listening(isListening: boolean) { if (ring) show({ ...ring, isListening }); },
    /** Called every second: brings back what was put off, and asks again when nobody answered. */
    look() {
      const time = now();
      const due = resting.filter(({ until }) => until <= time);
      if (due.length > 0) {
        resting = resting.filter(({ until }) => until > time);
        for (const { ring: item } of due) queue(item);
      }
      if (!ring || time < nextLook) return;
      if (ring.mood === "calling" || ring.mood === "message") open({ ...ring, mood: "checking" });
      else noAnswer();
    },
    /** The user took it off their list. */
    drop(id: string) {
      line = line.filter((item) => item.id !== id);
      resting = resting.filter((item) => item.ring.id !== id);
      if (ring?.id === id) close();
    },
  };
}
export type Ringer = ReturnType<typeof createRinger>;
