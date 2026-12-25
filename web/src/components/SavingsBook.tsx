"use client";

import { type FormEvent, useState } from "react";
import { goalSchema, totalSaved } from "@/lib/savings";
import { rupees } from "@/lib/verdict";
import { useSavings } from "./useSavings";

const HOW = { cheaper: "Sasta wala liya", skipped: "Nahi liya" } as const;

function GoalForm({ onDone }: { onDone: () => void }) {
  const { book, setGoal } = useSavings();
  const [problem, setProblem] = useState<string | null>(null);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const targetInr = Number(String(form.get("target")).replace(/[^\d.]/g, ""));
    const goal = goalSchema.safeParse({ name: form.get("name"), targetInr: Math.round(targetInr) });
    if (!goal.success) return setProblem("Naam likho, aur ₹100 se ₹1 crore ke beech ka amount.");
    if (!setGoal(goal.data)) return setProblem("Is phone mein save nahi ho paaya.");
    onDone();
  }

  return (
    <form className="goal-form" onSubmit={save}>
      <label>Kis liye bacha rahe ho?<input name="name" defaultValue={book.goal?.name} placeholder="Goa trip" maxLength={60} autoComplete="off" /></label>
      <label>Kitna chahiye?<input name="target" defaultValue={book.goal?.targetInr} placeholder="₹20,000" inputMode="numeric" maxLength={14} autoComplete="off" /></label>
      {problem && <p className="error" role="alert">{problem}</p>}
      <button type="submit">Goal pakka</button>
    </form>
  );
}

/** The shopper's goal, how far along it is, and each saving that got it there. */
export function SavingsBook({ showEntries = false }: { showEntries?: boolean }) {
  const { book, remove } = useSavings();
  const [isEditing, setIsEditing] = useState(false);
  const { goal, entries } = book;
  const saved = totalSaved(book);

  if (isEditing) return <section className="savings" aria-label="Bachat khata"><GoalForm onDone={() => setIsEditing(false)} /></section>;
  return (
    <section className="savings" aria-label="Bachat khata">
      <div className="goal">
        <h3>{goal ? goal.name : saved > 0 ? "Ab tak ki bachat" : "Kisi cheez ke liye bacha rahe ho?"}</h3>
        <button type="button" onClick={() => setIsEditing(true)}>{goal ? "Badlo" : "Goal banao"}</button>
      </div>
      {(goal || saved > 0) && <p className="saved"><strong>{rupees(saved)}</strong>{goal && ` / ${rupees(goal.targetInr)}`}</p>}
      {goal && <progress value={Math.min(saved, goal.targetInr)} max={goal.targetInr} aria-label={`${goal.name} ki bachat`} />}
      {goal && saved >= goal.targetInr && <p className="reached">Ho gaya! {goal.name} ke paise ban gaye.</p>}
      {showEntries && entries.length > 0 && (
        <details>
          <summary>Khata dekho ({entries.length})</summary>
          <ul>
            {entries.map(({ id, product, how, amountInr }) => (
              <li key={id}>
                <span>{product}<small>{HOW[how]}</small></span>
                <strong>{rupees(amountInr)}</strong>
                <button type="button" onClick={() => remove(id)} aria-label={`${product} hatao`}>Hatao</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
