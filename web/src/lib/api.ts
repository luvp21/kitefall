import "server-only";
import { z } from "zod";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 40;
const MAX_BODY_CHARS = 60_000;
const hits = new Map<string, number[]>();

export const messagesSchema = z.array(z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(600),
})).min(1).max(20);

/** Per-server limit that stops one visitor from draining the credits. Hosting needs a shared one too. */
function isOverLimit(request: Request): boolean {
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const now = Date.now();
  const recent = (hits.get(visitor) ?? []).filter((time) => now - time < WINDOW_MS);
  hits.set(visitor, [...recent, now]);
  if (hits.size > 5000) hits.clear();
  return recent.length >= MAX_PER_WINDOW;
}

const failure = (status: number, error: string) => Response.json({ error }, { status });

/** Shared checks for every route: rate limit, size, shape and safe error messages. */
export function handler<T>(schema: z.ZodType<T>, run: (input: T) => Promise<object>, maxChars = MAX_BODY_CHARS) {
  return async (request: Request): Promise<Response> => {
    if (isOverLimit(request)) return failure(429, "Thoda dheere, bhai. Ek minute baad try karo.");
    const body = await request.text();
    if (body.length > maxChars) return failure(413, "Ye bahut bada hai. Thoda chhota bhejo.");
    let input: T;
    try {
      input = schema.parse(JSON.parse(body));
    } catch {
      return failure(400, "Message samajh nahi aaya.");
    }
    try {
      return Response.json(await run(input));
    } catch (error) {
      console.error("Request failed:", error);
      return failure(502, "Bhai ka network atak gaya. Dobara try karo.");
    }
  };
}
