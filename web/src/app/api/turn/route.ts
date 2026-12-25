import { z } from "zod";
import { handler, messagesSchema } from "@/lib/api";
import { ask, readFacts } from "@/lib/bhai";
import { factsSchema, nextQuestion, questionSchema } from "@/lib/facts";

const input = z.object({ messages: messagesSchema, facts: factsSchema, asked: z.array(questionSchema).max(20) });

/** Reads the latest message, then asks one question or says it is ready to decide. */
export const POST = handler("turn", input, async ({ messages, facts: known, asked }) => {
  const facts = await readFacts(messages, known);
  const question = nextQuestion(facts, asked);
  if (!question) return { facts, asked, reply: null };
  return { facts, asked: [...asked, question], reply: await ask(question, messages) };
});
