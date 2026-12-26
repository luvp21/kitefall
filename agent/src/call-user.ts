import { inWords } from "./language.ts";
import type { Choice } from "./popup.ts";
import type { Task } from "./tasks.ts";
import type { Question } from "./worker.ts";

type Options = {
  popUp: (title: string, body: string, choices: readonly Choice[], signal: AbortSignal) => Promise<string | null>;
  answer: (id: string, answer: string) => boolean;
  /** How long a question may wait before it comes up over everything. */
  unseenMs?: number;
  /** True while the user is concentrating. Then a question waits until that is over. */
  isQuiet?: () => boolean;
};

/** The board, the voice or the phone asks first. After this long without an answer, nobody saw it. */
const UNSEEN_MS = 60_000;
/** A pop-up has little room, and nobody should say yes to something they can only see half of. */
const MOST_DETAIL = 160;
const SEEN = "seen";

type Waiting = Pick<Task, "id" | "title" | "note"> & { question: Question };
/** The words and buttons for one question. Only a short one can be answered here. */
export function callFor({ title, note: { language }, question: { kind, text, detail = "" } }: Waiting): { heading: string; body: string; choices: Choice[] } {
  if (kind === "takeover") {
    return { heading: inWords(language, "Kitefall needs you for a moment", "Kitefall ko ek minute tumhari zaroorat hai"), body: `${title}: ${text}`, choices: [{ name: "yes", label: inWords(language, "I’ve done it", "Ho gaya") }, { name: "no", label: inWords(language, "Skip it", "Chhod do") }] };
  }
  const heading = inWords(language, "Kitefall is waiting for your answer", "Kitefall tumhare jawab ka intezaar kar raha hai");
  if (kind === "approve" && detail.length <= MOST_DETAIL) return { heading, body: `${title}: ${text}${detail ? `\n${detail}` : ""}`, choices: [{ name: "yes", label: inWords(language, "Yes", "Haan") }, { name: "no", label: inWords(language, "No", "Nahi") }] };
  return { heading, body: `${title}: ${text}\n${inWords(language, "Answer it on the board.", "Board par jawab do.")}`, choices: [{ name: SEEN, label: inWords(language, "Okay", "Theek hai") }] };
}

/**
 * A CAPTCHA or a sign-in stops a job until the user is there, so it comes up over whatever they are doing, at once.
 * Any other question comes up there if nobody has answered it for a while. All of them go away once they are answered.
 */
export function createCaller({ popUp, answer, unseenMs = UNSEEN_MS, isQuiet = () => false }: Options) {
  let open: readonly { question: Question; stop: AbortController }[] = [];
  return (list: readonly Task[]) => {
    const waiting = list.flatMap(({ id, title, note, question }) => (question ? [{ id, title, note, question }] : []));
    for (const { question, stop } of open) if (!waiting.some((task) => task.question === question)) stop.abort();
    const fresh = waiting.filter(({ question }) => !open.some((item) => item.question === question)).map((task) => ({ ...task, stop: new AbortController() }));
    open = [...open.filter(({ stop }) => !stop.signal.aborted), ...fresh];
    for (const { stop, ...task } of fresh) {
      const { heading, body, choices } = callFor(task);
      const call = () => void popUp(heading, body, choices, stop.signal).then((picked) => { if (picked && picked !== SEEN && !stop.signal.aborted) answer(task.id, picked); });
      if (task.question.kind === "takeover") { call(); continue; }
      const timer = setInterval(() => { if (isQuiet()) return; clearInterval(timer); call(); }, unseenMs);
      timer.unref();
      stop.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
    }
  };
}
