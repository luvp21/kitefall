"use client";

import { useMemo, useSyncExternalStore } from "react";
import { type Book, type Entry, type Goal, parseBook, withEntry, withoutEntry } from "@/lib/savings";

const KEY = "bada-bhai:savings";
const CHANGED = "bada-bhai:savings-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage is blocked, so there is nothing saved to show.
  }
}

/** Always starts from what is stored, so another open tab's entries are kept. Returns false if the device refuses. */
function change(update: (book: Book) => Book): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(update(parseBook(read()))));
  } catch (cause) {
    console.error("Could not save the ledger:", cause);
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

/** The savings ledger, kept on this device only. */
export function useSavings() {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const book = useMemo(() => parseBook(stored), [stored]);
  return {
    book,
    setGoal: (goal: Goal) => change((current) => ({ ...current, goal })),
    add: (entry: Entry) => change((current) => withEntry(current, entry)),
    remove: (id: string) => change((current) => withoutEntry(current, id)),
  };
}
