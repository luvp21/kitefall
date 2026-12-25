"use client";

import type { Choice } from "@/lib/savings";
import { rupees } from "@/lib/verdict";
import { CLOSE_URL } from "./BubblePanel";

const LABEL = { cheaper: "Sasta wala pakka", skipped: "Nahi lena" } as const;

type Props = { choices: Choice[]; isBubble: boolean; onChoose: (choice: Choice) => void; onRestart: () => void };

/** After the verdict: commit to a saving, or just finish. */
export function DecisionBar({ choices, isBubble, onChoose, onRestart }: Props) {
  const isOnlyOption = choices.length === 0;
  const style = isOnlyOption ? "again" : "again quiet";
  return (
    <div className="composer">
      {choices.map((choice, index) => (
        <button key={choice.how} type="button" className={index === 0 ? "again choice" : "again choice quiet"} onClick={() => onChoose(choice)}>
          {LABEL[choice.how]}<small>{rupees(choice.amountInr)} bachat</small>
        </button>
      ))}
      {choices.length < 2 && (isBubble
        ? <a className={style} href={CLOSE_URL}>{isOnlyOption ? "Theek hai, bhai" : "Theek hai"}</a>
        : <button type="button" className={style} onClick={onRestart}>{isOnlyOption ? "Kuch aur poochna hai" : "Kuch aur"}</button>)}
    </div>
  );
}
