import { z } from "zod";
import { handler } from "@/lib/api";
import { speak } from "@/lib/bhai";

const input = z.object({ text: z.string().trim().min(1).max(500) });

/** Returns Bada Bhai's voice as base64 MP3. */
export const POST = handler("speak", input, async ({ text }) => ({ audio: await speak(text) }));
