import { type Message, type Move, type Tool, WORK_MODEL, nextMove } from "../sarvam.ts";
import { NUDGE, createRepeatGuard } from "./repeats.ts";

/** Ends the turns, or sends the agent back to work with a reason. */
export type Closed<T> = { done: T } | { again: string };
export type Turns<T> = {
  messages: readonly Message[]; tools: readonly Tool[]; signal: AbortSignal;
  perform: (move: Move) => Promise<string>;
  /** The tool that ends the work, and what to do when it is called. `isLast` means there is no time left to go on. */
  closing: string; close: (move: Move, isLast: boolean) => Promise<Closed<T>>;
  maxSteps: number; maxTokens?: number; wrapUpAfter?: number; maxMs?: number;
  onDraft?: (draft: string | null) => void;
  onTokens?: (used: number) => void;
  /** What the user said since the last move. */
  hear?: () => readonly string[];
  /** Asked once when the steps run out. True means the same number again. */
  mayGoOn?: () => Promise<boolean>;
  /** Only tests bring their own model. */
  think?: typeof nextMove;
};

export const heardNow = (said: readonly string[]) => `The user just said this while you were working:\n${said.join("\n")}\n\nIt is what they want now. If it changes your direction, switch at once and keep what is still useful. Don't go on with the old plan.`;
const OUT_OF_TIME = "There is no time left. Close now with what you have. Say honestly what is done and what is not.";

/** Lets one agent make moves until it closes its work. The lead, its helpers and the checker all run on this. */
export async function takeTurns<T>({ messages: first, tools, signal, perform, closing, close, maxSteps, maxTokens = Infinity, wrapUpAfter = Infinity, maxMs = Infinity, onDraft, onTokens, hear, mayGoOn, think = nextMove }: Turns<T>): Promise<T | null> {
  let messages = first;
  let tokens = 0;
  let limit = maxSteps;
  let hasAsked = false;
  const isRepeat = createRepeatGuard();
  const endsAt = Date.now() + maxMs;
  const add = (...more: Message[]) => { messages = [...messages, ...more]; };

  const ask = async (only?: string) => {
    onDraft?.("");
    // Passing something to draw on is also what turns the thinking down.
    const reply = await think(WORK_MODEL, messages, tools, signal, only, (draft) => { if (draft) onDraft?.(draft); });
    onDraft?.(null);
    tokens += reply.tokens;
    onTokens?.(reply.tokens);
    signal.throwIfAborted();
    return reply;
  };
  const answer = (move: Move, content: string) => add(
    { role: "assistant", content: "", tool_calls: [{ id: move.id, type: "function", function: { name: move.name, arguments: JSON.stringify(move.args) } }] },
    { role: "tool", tool_call_id: move.id, content },
  );

  for (let step = 0; tokens < maxTokens && Date.now() < endsAt; step += 1) {
    if (step >= limit) {
      if (hasAsked || !await mayGoOn?.()) break;
      hasAsked = true;
      limit += maxSteps;
    }
    const said = hear?.() ?? [];
    if (said.length > 0) add({ role: "user", content: heardNow(said) });
    const { move, text } = await ask();
    if (!move) {
      add({ role: "assistant", content: text }, { role: "user", content: "Use one of the tools, with valid arguments." });
      continue;
    }
    if (move.name === closing) {
      const closed = await close(move, false);
      if ("done" in closed) return closed.done;
      answer(move, closed.again);
      continue;
    }
    const outcome = await perform(move);
    const repeat = isRepeat({ name: move.name, args: { ...move.args, plan_step: undefined } }, outcome);
    const notes = [repeat === "fine" ? "" : NUDGE, step >= wrapUpAfter ? `(Step ${step + 1} of ${limit}. Wrap up soon with what you have.)` : ""].filter(Boolean);
    answer(move, [outcome, ...notes].join("\n\n"));
    if (repeat === "stop") break;
  }
  add({ role: "user", content: OUT_OF_TIME });
  const { move } = await ask(closing);
  if (move?.name !== closing) return null;
  const closed = await close(move, true);
  return "done" in closed ? closed.done : null;
}
