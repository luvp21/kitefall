import type { Library } from "../../src/crew/lookups.ts";
import type { nextMove } from "../../src/sarvam.ts";
import { createLinks } from "../../src/links.ts";

type Asked = { messages: { role: string; content: string }[]; only?: string };
/** A model that says exactly what it is told to. `asked` keeps what it was shown. */
export function script(moves: ({ name: string; args?: Record<string, unknown> } | null)[]) {
  const asked: Asked[] = [];
  const think: typeof nextMove = async (_model, messages, _tools, _signal, only) => {
    asked.push({ messages: messages.map(({ role, content }) => ({ role, content })), only });
    const move = moves[Math.min(asked.length, moves.length) - 1];
    return { move: move && { id: String(asked.length), args: {}, ...move }, text: "", tokens: 10 };
  };
  return { asked, think, last: () => asked.at(-1)?.messages.at(-1)?.content ?? "" };
}
export const makeLibrary = (readPages: Library["readPages"] = async (urls) => urls.map((url) => `## ${url}\nThe price is 499`).join("\n")): Library => ({
  links: createLinks({ said: "", allowedLocal: [], lookUpVideo: async () => { throw new Error("no videos here"); } }),
  allowedLocal: [], signal: new AbortController().signal, readPages, isCarrying: (value) => JSON.stringify(value ?? "").includes("secret"), searched: new Map(), misses: new Map(),
});
