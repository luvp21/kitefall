import type { Job } from "./sky.ts";

/** A message that was sent while the laptop was closed. `isSorted` is false until its jobs are found. A reminder or a rule has no jobs. */
export type Sent = { text: string; sentAt: number; taskIds: readonly string[]; isSorted: boolean };
/** Everything that was waiting when the laptop came back. */
export type Arrival = { at: number; sent: readonly Sent[] };
export type HungState = "new" | "next" | "working" | "asks" | "yours" | "cut" | "failed";
/** One thing on the line. `key` stays the same when a message turns into its first job. `minutes` is a guess of how long the user's own last step takes. */
export type Hung = { key: string; id: string; title: string; said: string; sentAt: number; state: HungState; minutes: number | null };

const WORDLESS = "A voice note or a file";
const STATES: Record<Job["status"], HungState> = { queued: "next", working: "working", waiting: "asks", done: "cut", failed: "failed", stopped: "failed" };
const isYours = ({ status, result, stepDoneAt }: Job) => status === "done" && Boolean(result?.yourStep) && stepDoneAt === null;

/** What hangs on the line: first the messages in the user's words, then the jobs that were in them. The board uses this too. */
export function hungOf({ sent }: Arrival, jobs: readonly Job[]): Hung[] {
  return sent.flatMap(({ text, sentAt, taskIds, isSorted }, index): Hung[] => {
    const said = text.trim() || WORDLESS;
    if (!isSorted) return [{ key: `${index}`, id: `sent-${index}`, title: said, said, sentAt, state: "new", minutes: null }];
    return taskIds.flatMap((id, place) => {
      const job = jobs.find((item) => item.id === id);
      return job ? [{ key: place === 0 ? `${index}` : `${index}.${place}`, id, title: job.title, said, sentAt, state: isYours(job) ? "yours" : STATES[job.status], minutes: job.result?.yourStep?.minutes ?? null }] : [];
    });
  });
}

/** How it went, once nothing is going on any more. It counts and never praises. */
export function sumUp(hung: readonly Pick<Hung, "state">[]): { title: string; rest: string } | null {
  const count = (state: HungState) => hung.filter((item) => item.state === state).length;
  const [cut, yours, failed] = [count("cut"), count("yours"), count("failed")];
  if (hung.length === 0 || cut + yours + failed < hung.length) return null;
  const rest = [yours > 0 && `${yours} ${yours === 1 ? "needs" : "need"} a small step from you`, failed > 0 && `${failed} didn’t finish`].filter(Boolean).join(", ");
  const title = cut === hung.length ? "Nothing left hanging" : cut > 0 ? `${cut} of ${hung.length} cut loose` : yours > 0 ? "Ready for you" : "That didn’t work";
  return { title, rest: rest && `${rest}.` };
}

/** Keeps what came in with the laptop, until the user puts it away. What comes while the last pile is still going on joins it. */
export function createArrival(onChange: (arrival: Arrival | null) => void, isGoing: (arrival: Arrival) => boolean, now = Date.now) {
  let arrival: Arrival | null = null;
  const change = (next: Arrival | null) => { arrival = next; onChange(next); };
  return {
    get: () => arrival,
    /** Returns how to tell which jobs were in each of them, and what it says if it was spoken. */
    open(messages: readonly Pick<Sent, "text" | "sentAt">[]) {
      const before = arrival && isGoing(arrival) ? arrival : { at: now(), sent: [] };
      change({ at: before.at, sent: [...before.sent, ...messages.map(({ text, sentAt }) => ({ text, sentAt, taskIds: [], isSorted: false }))] });
      return (index: number, text: string, taskIds: readonly string[]) => {
        if (arrival?.at !== before.at) return;
        const place = before.sent.length + index;
        change({ ...arrival, sent: arrival.sent.map((item, at) => (at === place ? { ...item, text, taskIds, isSorted: true } : item)) });
      };
    },
    putAway: () => change(null),
  };
}
export type Arrivals = ReturnType<typeof createArrival>;
