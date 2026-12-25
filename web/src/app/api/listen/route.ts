import { z } from "zod";
import { handler } from "@/lib/api";
import { listen } from "@/lib/sarvam";

/** Thirty seconds of phone audio, the most Saaras takes at once, fits well inside this. */
const MAX_AUDIO_CHARS = 2_000_000;
const input = z.object({
  audio: z.string().max(MAX_AUDIO_CHARS).regex(/^[A-Za-z0-9+/]+=*$/),
  type: z.enum(["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg"]),
});

/** Turns a voice note into text. The recording is never stored. */
export const POST = handler("listen", input, async ({ audio, type }) => {
  const recording = new Blob([Buffer.from(audio, "base64")], { type });
  return { text: (await listen(recording)).slice(0, 600) };
}, MAX_AUDIO_CHARS + 1000);
