import type { Line, LinkLine } from "./line.ts";
import { openMeta, readMeta } from "./meta.ts";
import { type Share, openShare } from "./share.ts";
import { openLine, readAccount } from "./twilio.ts";

const POLL_EVERY_MS = 2500;
/** There are no buttons and no documents here. A picture goes through a link, or is left out while there is none. */
const withLinks = (line: LinkLine, share: Share): Line => ({
  name: "WhatsApp", pauseMs: POLL_EVERY_MS, poll: line.poll, stop: share.stop,
  async send(text, { file } = {}) {
    const link = file && share.put(file.data, file.type);
    if (text || link) await line.send(text, link ?? undefined);
  },
});

/** Opens WhatsApp with whichever service is set up in .env, or returns null if none is. Meta's own goes first. */
export async function openWhatsApp(env: NodeJS.ProcessEnv): Promise<Line | null> {
  const meta = readMeta(env);
  if (meta) {
    const { line, door, connect } = openMeta(meta);
    const onOpen = (address: string) => void connect(address).then(() => console.log("WhatsApp messages reach this laptop now."), (cause) => console.error("WhatsApp messages can't reach this laptop:", cause.message));
    return withLinks(line, await openShare({ door, onOpen }));
  }
  const twilio = readAccount(env);
  return twilio && withLinks(openLine(twilio), await openShare());
}
