import { type Language, inWords } from "./language.ts";

/** One small thing to do now. `text` is read on the board, `say` is spoken. */
export type Move = { text: string; say: string; minutes: number };
export type Mood = "thinking" | "going" | "speaking" | "listening" | "resting" | "over";
export type Lift = { goal: string; language: Language; taskId: string | null; startedAt: number; endedAt: number | null; moves: Move[]; at: number; mood: Mood; line: string; heard: string; restUntil: number | null };
export type Help =
  | { kind: "done" | "going"; line: string }
  | { kind: "smaller"; line: string; moves: Move[] }
  | { kind: "hand_over"; line: string; job: string }
  | { kind: "pause"; line: string; minutes: number };

type Options = {
  /** How long the laptop may be quiet before Kitefall asks if something is in the way. */
  quietMs: number;
  idleMs: () => Promise<number>;
  say: (line: string) => Promise<void>;
  hush: () => void;
  /** Listens for one answer. Once the signal fires it stops at once, and nothing is sent. */
  hear: (signal: AbortSignal) => Promise<string>;
  cut: (goal: string, language: Language) => Promise<Move[]>;
  help: (lift: Lift, trouble: string) => Promise<Help>;
  handOver: (job: string) => Promise<void>;
  onDone: (taskId: string | null, goal: string) => void;
  onChange: (lift: Lift | null) => void;
  now?: () => number;
};

const MINUTE = 60_000;
const FORGOTTEN_MS = 60 * MINUTE;
const BACK_MS = 3000;
const OVER_STAYS_MS = 20_000;
export const askLine = (language: Language) => inWords(language, "Where is it getting stuck? Tell me, and I will make it smaller.", "कहाँ अटक रहा है? बोल दो, मैं इसे और छोटा कर देता हूँ।");
const endLine = (language: Language) => inWords(language, "That is done. Starting was the hard part, and you did it.", "हो गया! शुरू करना ही मुश्किल था, और वो तुमने कर दिया।");

/** Gets the user moving on something they keep putting off, one tiny move at a time. */
export function createLift({ quietMs, idleMs, say, hush, hear, cut, help, handOver, onDone, onChange, now = Date.now }: Options) {
  let lift: Lift | null = null;
  let turn = new AbortController();
  let movedAt = 0;
  let hasAsked = false;

  const show = (update: Partial<Lift>) => { if (lift) { lift = { ...lift, ...update }; onChange(lift); } };
  /** Whatever the user does wins: it ends the talking, listening or thinking that was going on. */
  const takeTurn = () => { turn.abort(); hush(); turn = new AbortController(); movedAt = now(); return turn.signal; };
  const end = () => { turn.abort(); hush(); lift = null; onChange(null); };

  async function speak(line: string, signal: AbortSignal, after: Partial<Lift> = { mood: "going" }) {
    show({ mood: "speaking", line });
    await say(line);
    if (!signal.aborted) { movedAt = now(); show(after); }
  }

  async function start(goal: string, taskId: string | null = null, language: Language = "English", ready: Move[] = []) {
    const signal = takeTurn();
    hasAsked = false;
    lift = { goal, language, taskId, startedAt: now(), endedAt: null, moves: [], at: 0, mood: "thinking", line: "", heard: "", restUntil: null };
    onChange(lift);
    try {
      const moves = ready.length > 0 ? ready : await cut(goal, language);
      if (signal.aborted) return;
      show({ moves, startedAt: now() });
      await speak(moves[0].say, signal);
    } catch (cause) {
      if (!signal.aborted) end();
      throw cause;
    }
  }

  async function done() {
    if (!lift || lift.moves.length === 0 || lift.mood === "over") return;
    const signal = takeTurn();
    hasAsked = false;
    const at = lift.at + 1;
    show({ at, heard: "", restUntil: null });
    if (at < lift.moves.length) { await speak(lift.moves[at].say, signal); return; }
    const { taskId, goal } = lift;
    const line = endLine(lift.language);
    show({ mood: "over", line, endedAt: now() });
    onDone(taskId, goal);
    await say(line);
  }

  async function answer(trouble: string) {
    if (!lift || lift.moves.length === 0 || lift.mood === "over") return;
    const signal = takeTurn();
    show({ mood: "thinking", heard: trouble, restUntil: null });
    let given: Help;
    try {
      given = await help(lift, trouble);
    } catch (cause) {
      if (!signal.aborted) show({ mood: "going" });
      throw cause;
    }
    if (signal.aborted || !lift) return;
    if (given.kind === "done") { await done(); return; }
    if (given.kind === "smaller") show({ moves: [...lift.moves.slice(0, lift.at), ...given.moves, ...lift.moves.slice(lift.at + 1)] });
    const after: Partial<Lift> = given.kind === "pause" ? { mood: "resting", restUntil: now() + given.minutes * MINUTE } : { mood: "going" };
    // The model often left the new move out of its line, so it is always added here.
    await speak(given.kind === "smaller" ? `${given.line} ${given.moves[0].say}` : given.line, signal, after);
    if (signal.aborted || given.kind !== "hand_over") return;
    end();
    await handOver(given.job);
  }

  async function ask() {
    if (!lift || lift.moves.length === 0 || lift.mood === "over") return;
    const signal = takeTurn();
    hasAsked = true;
    show({ heard: "", restUntil: null });
    await speak(askLine(lift.language), signal, { mood: "listening" });
    if (signal.aborted) return;
    const heard = await hear(signal);
    if (signal.aborted) return;
    if (heard) await answer(heard); else show({ mood: "going" });
  }

  /** Looks once. Asks at most one time, and then waits until the user is back. */
  async function look() {
    if (!lift) return;
    if (lift.endedAt !== null) { if (now() - lift.endedAt > OVER_STAYS_MS) end(); return; }
    const signal = turn.signal;
    if (lift.mood === "resting") {
      if (lift.restUntil === null || now() < lift.restUntil) return;
      hasAsked = false;
      show({ restUntil: null, heard: "" });
      await speak(lift.moves[lift.at].say, takeTurn());
      return;
    }
    if (lift.mood !== "going") return;
    if (now() - movedAt > FORGOTTEN_MS) { end(); return; }
    const idle = await idleMs();
    if (signal.aborted || lift?.mood !== "going") return;
    if (idle < BACK_MS) hasAsked = false;
    // A call or a form on paper keeps the laptop quiet too, so a move first gets the time it needs.
    const patience = Math.max(quietMs, lift.moves[lift.at].minutes * MINUTE);
    if (!hasAsked && idle >= quietMs && now() - movedAt >= patience) await ask();
  }

  return { get: () => lift, start, done, ask, answer, look, stop: end };
}
