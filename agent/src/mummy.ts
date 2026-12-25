import type { Reply } from "./mummy-words.ts";

export type Mood = "watching" | "speaking" | "listening" | "resting";
/** What the board shows. Level goes from 0, calm, to 3, "Sharma ji ka beta". */
export type Sitting = { goal: string; taskId: string | null; startedAt: number; endsAt: number; mood: Mood; level: number; caught: number; line: string; heard: string; restUntil: number | null };
export type Site = { site: string; title: string };
export type Caught = { goal: string; level: number; idleMinutes: number; site: Site | null };
export type Waits = { idleMs: number; siteMs: number; againMs: number };

type Options = {
  waits: Waits;
  idleMs: () => Promise<number>;
  /** Says it out loud and comes back when it has been said. */
  say: (line: string, level: number) => Promise<void>;
  /** Listens for one answer. Once she is gone, it stops at once and nothing is sent. */
  hear: (signal: AbortSignal) => Promise<string>;
  scold: (caught: Caught) => Promise<string>;
  judge: (sitting: Sitting, heard: string) => Promise<Reply>;
  handOver: (job: string) => Promise<void>;
  onDone: (taskId: string) => void;
  onChange: (sitting: Sitting | null) => void;
  now?: () => number;
};

const MINUTE = 60_000;
const MAX_LEVEL = 3;
const CALM_AFTER_MS = 5 * MINUTE;
const BACK_MS = 3000;
/** Nobody is in the room, so she stops calling until someone touches the laptop. */
const MAX_UNANSWERED = 3;
export const START_LINE = "चलो बेटा, बैठो। मैं यहीं हूँ, और सब देख रही हूँ।";
const DONE_LINE = "शाबाश बेटा! देखा, इतना सा ही काम था।";
const TIME_LINE = "बस, time हो गया। अब उठो, और पानी पी लो।";

/** Sits with the user while they do the part only they can do. */
export function createMummy({ waits, idleMs, say, hear, scold, judge, handOver, onDone, onChange, now = Date.now }: Options) {
  let sitting: Sitting | null = null;
  let seen: (Site & { at: number }) | null = null;
  let calledAt = 0;
  let unanswered = 0;
  let isBusy = false;
  let ears = new AbortController();

  const show = (update: Partial<Sitting>) => { if (sitting) { sitting = { ...sitting, ...update }; onChange(sitting); } };
  const isStill = (startedAt: number) => sitting?.startedAt === startedAt;
  const end = () => { ears.abort(); sitting = null; onChange(null); };

  async function speak(line: string, level: number) {
    show({ mood: "speaking", line });
    await say(line, level);
  }

  async function leave(line: string) {
    const was = sitting?.startedAt;
    await speak(line, 0);
    if (was && isStill(was)) end();
  }

  async function follow(reply: Reply) {
    if (!sitting) return;
    const { startedAt, taskId, level } = sitting;
    await speak(reply.line, reply.verdict === "excuse" ? level : 0);
    if (!isStill(startedAt)) return;
    if (reply.verdict === "break") show({ level: 0, mood: "resting", restUntil: now() + reply.minutes * MINUTE });
    if (reply.verdict === "back") show({ level: 0 });
    if (reply.verdict === "done") { end(); if (taskId) onDone(taskId); }
    if (reply.verdict === "hand_over") { end(); await handOver(reply.job); }
  }

  async function call(site: Site | null, idle: number) {
    if (!sitting) return;
    const { startedAt, goal } = sitting;
    show({ level: Math.min(MAX_LEVEL, sitting.level + 1), caught: sitting.caught + 1, heard: "" });
    const line = await scold({ goal, level: sitting.level, idleMinutes: Math.round(idle / MINUTE), site });
    if (!isStill(startedAt)) return;
    await speak(line, sitting.level);
    if (!isStill(startedAt)) return;
    show({ mood: "listening" });
    const heard = await hear(ears.signal);
    if (!isStill(startedAt)) return;
    unanswered = heard ? 0 : unanswered + 1;
    show({ heard });
    if (heard) await follow(await judge(sitting, heard));
  }

  /** Looks once. Called every second or so while she is there. */
  async function look() {
    if (!sitting || isBusy) return;
    isBusy = true;
    try {
      if (now() >= sitting.endsAt) { await leave(TIME_LINE); return; }
      if (sitting.restUntil !== null) {
        if (now() < sitting.restUntil) return;
        calledAt = now();
        show({ restUntil: null, mood: "watching" });
      }
      const idle = await idleMs();
      if (!sitting) return;
      if (idle < BACK_MS) unanswered = 0;
      if (sitting.level > 0 && now() - calledAt > CALM_AFTER_MS) show({ level: 0 });
      const site = seen && now() - seen.at >= waits.siteMs ? seen : null;
      const isAway = idle >= waits.idleMs && unanswered < MAX_UNANSWERED;
      if ((!site && !isAway) || now() - calledAt < waits.againMs) return;
      try {
        await call(site && { site: site.site, title: site.title }, idle);
      } finally {
        calledAt = now();
        if (sitting?.restUntil === null) show({ mood: "watching" });
      }
    } finally {
      isBusy = false;
    }
  }

  return {
    get: () => sitting,
    look,
    start({ goal, taskId = null, minutes }: { goal: string; taskId?: string | null; minutes: number }) {
      const at = now();
      calledAt = at; unanswered = 0; seen = null; ears.abort(); ears = new AbortController();
      sitting = { goal, taskId, startedAt: at, endsAt: at + minutes * MINUTE, mood: "watching", level: 0, caught: 0, line: START_LINE, heard: "", restUntil: null };
      onChange(sitting);
      return say(START_LINE, 0);
    },
    stop: end,
    /** The step was ticked while she was there. */
    praise: () => leave(DONE_LINE),
    /** The distracting page in front right now, or null once it is gone. */
    see(site: Site | null) {
      if (!sitting) return;
      seen = site && { ...site, at: seen?.site === site.site ? seen.at : now() };
    },
  };
}
export type Mummy = ReturnType<typeof createMummy>;
