import { z } from "zod";
import { handler, messagesSchema } from "@/lib/api";
import { giveVerdict } from "@/lib/bhai";
import { factsSchema } from "@/lib/facts";
import { offerSchema } from "@/lib/offers";

const input = z.object({ messages: messagesSchema, facts: factsSchema, offers: z.array(offerSchema).max(20).nullable() });

export const POST = handler("verdict", input, ({ messages, facts, offers }) => giveVerdict(messages, facts, offers));
