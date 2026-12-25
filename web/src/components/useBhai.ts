"use client";

import { useRef, useState } from "react";
import { EMPTY_FACTS, type Facts, type Question } from "@/lib/facts";
import type { CartReading } from "@/lib/cart";
import type { SearchResult } from "@/lib/offers";
import type { Decision } from "@/lib/verdict";
import { shrinkImage } from "./shrinkImage";

export type Message = { role: "user" | "assistant"; content: string };
export type SearchState = { status: "idle" | "searching" } | SearchResult;
type Turn = { facts: Facts; asked: Question[]; reply: string | null };

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "Bhai ka network atak gaya. Dobara try karo.");
  return data as T;
}

/** Runs one consultation. The price search starts as soon as the product is known, while questions continue. */
export function useBhai() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [facts, setFacts] = useState<Facts>(EMPTY_FACTS);
  const [asked, setAsked] = useState<Question[]>([]);
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const [decision, setDecision] = useState<Decision | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<{ key: string; result: Promise<SearchResult> } | null>(null);

  function startSearch({ product, priceInr }: Facts): Promise<SearchResult> | null {
    if (!product) return null;
    const key = `${product}|${priceInr}`;
    if (running.current?.key === key) return running.current.result;
    setSearch({ status: "searching" });
    const result = post<SearchResult>("search", { product, priceInr }).catch((): SearchResult => ({ status: "failed" }));
    running.current = { key, result };
    result.then((found) => {
      if (running.current?.key === key) setSearch(found);
    });
    return result;
  }

  async function send(text: string): Promise<boolean> {
    const content = text.trim();
    if (!content || isThinking || decision) return false;
    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    setIsThinking(true);
    setError(null);
    try {
      const turn = await post<Turn>("turn", { messages: next, facts, asked });
      setFacts(turn.facts);
      setAsked(turn.asked);
      const searching = startSearch(turn.facts);
      if (turn.reply) {
        setMessages([...next, { role: "assistant", content: turn.reply }]);
        return true;
      }
      const found = await searching;
      const offers = found?.status === "ok" ? found.offers : null;
      setDecision(await post<Decision>("verdict", { messages: next, facts: turn.facts, offers }));
      return true;
    } catch (cause) {
      setMessages(messages);
      setError(cause instanceof Error ? cause.message : "Kuch gadbad ho gayi. Dobara try karo.");
      return false;
    } finally {
      setIsThinking(false);
    }
  }

  async function sendCart(file: File): Promise<void> {
    if (isThinking || messages.length > 0) return;
    const sent: Message[] = [{ role: "user", content: "Ye raha mera cart." }];
    setMessages(sent);
    setIsThinking(true);
    setError(null);
    try {
      const reading = await post<CartReading>("cart", { image: await shrinkImage(file) });
      setFacts(reading.facts);
      setAsked(reading.asked);
      setMessages([...sent, { role: "assistant", content: reading.reply }]);
      startSearch(reading.facts);
    } catch (cause) {
      setMessages([]);
      setError(cause instanceof Error ? cause.message : "Ye photo nahi khul paayi.");
    } finally {
      setIsThinking(false);
    }
  }

  function reset() {
    running.current = null;
    setMessages([]);
    setFacts(EMPTY_FACTS);
    setAsked([]);
    setSearch({ status: "idle" });
    setDecision(null);
    setError(null);
  }

  return { messages, facts, search, decision, isThinking, error, send, sendCart, reset };
}
