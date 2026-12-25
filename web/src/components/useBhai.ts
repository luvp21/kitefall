"use client";

import { useRef, useState } from "react";
import { EMPTY_FACTS, type Facts, type Question } from "@/lib/facts";
import type { CartReading } from "@/lib/cart";
import type { GoalContext } from "@/lib/savings";
import type { SearchResult } from "@/lib/offers";
import type { Decision } from "@/lib/verdict";
import { post } from "./post";

export type Message = { role: "user" | "assistant"; content: string };
export type SearchState = { status: "idle" | "searching" } | SearchResult;
type Turn = { facts: Facts; asked: Question[]; reply: string | null };

/** Runs one consultation. The price search starts as soon as the product is known, while questions continue. */
export function useBhai(onReply: (text: string) => void, goal: GoalContext | null) {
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
        onReply(turn.reply);
        return true;
      }
      const found = await searching;
      const offers = found?.status === "ok" ? found.offers : null;
      const verdict = await post<Decision>("verdict", { messages: next, facts: turn.facts, offers, goal });
      setDecision(verdict);
      onReply(verdict.line);
      return true;
    } catch (cause) {
      setMessages(messages);
      setError(cause instanceof Error ? cause.message : "Kuch gadbad ho gayi. Dobara try karo.");
      return false;
    } finally {
      setIsThinking(false);
    }
  }

  async function sendCart(getImage: () => Promise<string>): Promise<void> {
    if (isThinking || messages.length > 0) return;
    const sent: Message[] = [{ role: "user", content: "Ye raha mera cart." }];
    setMessages(sent);
    setIsThinking(true);
    setError(null);
    try {
      const reading = await post<CartReading>("cart", { image: await getImage() });
      setFacts(reading.facts);
      setAsked(reading.asked);
      setMessages([...sent, { role: "assistant", content: reading.reply }]);
      onReply(reading.reply);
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

  return { messages, facts, search, decision, isThinking, error, setError, send, sendCart, reset };
}
