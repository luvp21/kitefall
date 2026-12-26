import { inWords } from "./language.ts";
import type { Choice } from "./popup.ts";
import type { Task } from "./tasks.ts";
import type { Question } from "./worker.ts";

type Options = {
  popUp: (title: string, body: string, choices: readonly Choice[], signal: AbortSignal) => Promise<string | null>;
  answer: (id: string, answer: string) => boolean;
};

/** A CAPTCHA or a sign-in stops a job until the user is there, so it comes up over whatever they are doing. It goes away once that is done. */
export function createCaller({ popUp, answer }: Options) {
  let open: readonly { question: Question; stop: AbortController }[] = [];
  return (list: readonly Task[]) => {
    const waiting = list.flatMap(({ id, title, note, question }) => (question?.kind === "takeover" ? [{ id, title, note, question }] : []));
    for (const { question, stop } of open) if (!waiting.some((task) => task.question === question)) stop.abort();
    const fresh = waiting.filter(({ question }) => !open.some((item) => item.question === question)).map((task) => ({ ...task, stop: new AbortController() }));
    open = [...open.filter(({ stop }) => !stop.signal.aborted), ...fresh];
    for (const { id, title, note: { language }, question, stop } of fresh) {
      const choices = [{ name: "yes", label: inWords(language, "I’ve done it", "Ho gaya") }, { name: "no", label: inWords(language, "Skip it", "Chhod do") }];
      void popUp(inWords(language, "Kitefall needs you for a moment", "Kitefall ko ek minute tumhari zaroorat hai"), `${title}: ${question.text}`, choices, stop.signal)
        .then((picked) => { if (picked && !stop.signal.aborted) answer(id, picked); });
    }
  };
}
