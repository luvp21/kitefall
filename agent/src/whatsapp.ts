import { extname } from "node:path";
import type { Line, LinkLine } from "./line.ts";
import { openMeta, readMeta } from "./meta.ts";
import { type Share, openShare } from "./share.ts";
import { inPieces } from "./telegram.ts";
import { openHandled, openLine, readAccount } from "./twilio.ts";

const POLL_EVERY_MS = 2500;
/** What fits under a picture, and in one message without one. */
const MAX_CAPTION = 1000;
const MAX_TEXT = 1500;
const MAX_DOCUMENT_BYTES = 16_000_000;
const OFFICE = "application/vnd.openxmlformats-officedocument";
/** What WhatsApp takes as a document or a picture through a link. */
const DOCUMENTS: Record<string, string> = {
  ".pdf": "application/pdf", ".doc": "application/msword", ".docx": `${OFFICE}.wordprocessingml.document`, ".pptx": `${OFFICE}.presentationml.presentation`, ".xlsx": `${OFFICE}.spreadsheetml.sheet`,
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
};

/** There are no buttons here, so every question says which words answer it. A picture goes through a link, or is left out while there is none. */
export function withLinks(line: LinkLine, share: Share): Line {
  async function send(text: string, link: string | null) {
    const [first = "", ...rest] = link ? inPieces(text, MAX_CAPTION) : [];
    if (link) await line.send(first, link);
    for (const piece of inPieces(link ? rest.join("\n") : text, MAX_TEXT)) if (piece.trim()) await line.send(piece);
  }
  return {
    name: "WhatsApp", pauseMs: POLL_EVERY_MS, poll: line.poll, stop: share.stop, maxDocumentBytes: MAX_DOCUMENT_BYTES,
    send: (text, { file } = {}) => send(text, file ? share.put(file.data, file.type) : null),
    ...(line.takesDocuments ? {
      async sendDocument(name: string, data: Buffer) {
        const type = DOCUMENTS[extname(name).toLowerCase()];
        if (!type) throw new Error(`WhatsApp doesn't take ${extname(name) || "such"} files`);
        const link = share.put(data, type, name);
        if (!link) throw new Error("There is no link to send it through right now");
        await line.send("", link);
      },
    } : {}),
  };
}

/** WhatsApp through Twilio, if that is set up in .env. It runs next to Telegram as well. `file` remembers what was dealt with. */
export async function openTwilio(env: NodeJS.ProcessEnv, file: string): Promise<Line | null> {
  const account = readAccount(env);
  const { KITEFALL_FILES_ADDRESS: address, KITEFALL_FILES_PORT: port } = env;
  return account && withLinks(openLine(account, openHandled(file, account.sid)), await openShare(address && port ? { at: { address, port: Number(port) } } : {}));
}

/** WhatsApp straight from Meta, if that is set up in .env. */
export async function openMetaLine(env: NodeJS.ProcessEnv): Promise<Line | null> {
  const meta = readMeta(env);
  if (!meta) return null;
  const { line, door, connect } = openMeta(meta);
  const onOpen = (address: string) => void connect(address).then(() => console.log("WhatsApp messages reach this laptop now."), (cause) => console.error("WhatsApp messages can't reach this laptop:", cause.message));
  return withLinks(line, await openShare({ door, onOpen }));
}
