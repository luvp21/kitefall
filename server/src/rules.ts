import { z } from "zod";

const words = { text: z.string().max(4096), parse_mode: z.literal("HTML").optional(), link_preview_options: z.looseObject({}).optional(), reply_markup: z.looseObject({}).optional() };
const under = { caption: z.string().max(1024).optional(), parse_mode: z.literal("HTML").optional() };
/** An upload carries everything as text, so buttons come as JSON. */
const buttons = z.string().max(20_000).optional();
const upload = z.instanceof(File);
const messageId = z.coerce.number().int().positive();
const picture = z.string().transform((text, context) => { try { return JSON.parse(text); } catch { context.addIssue("not JSON"); return z.NEVER; } })
  .pipe(z.object({ type: z.literal("photo"), media: z.literal("attach://picture"), ...under })).transform((media) => JSON.stringify(media));

/**
 * What a laptop may ask the bot to do. Everything not named here is dropped, as Telegram has fields that reach into other
 * chats, such as a reply to somebody else's message. The chat itself is always filled in by the server.
 */
const MAY = {
  sendMessage: z.object(words),
  editMessageText: z.object({ message_id: messageId, ...words }),
  editMessageReplyMarkup: z.object({ message_id: messageId, reply_markup: words.reply_markup }),
  sendChatAction: z.object({ action: z.string().max(40) }),
  sendPhoto: z.object({ photo: upload, ...under, reply_markup: buttons }),
  sendVoice: z.object({ voice: upload }),
  sendDocument: z.object({ document: upload }),
  editMessageMedia: z.object({ message_id: messageId, media: picture, picture: upload, reply_markup: buttons }),
} as const;

type Method = keyof typeof MAY;
export const isAllowed = (method: string): method is Method => Object.hasOwn(MAY, method);

/** The same request, limited to one chat. Null if something is wrong with it. */
export function limitTo(chat: number, method: Method, given: object): object | null {
  const isUpload = given instanceof FormData;
  const { data } = MAY[method].safeParse(isUpload ? Object.fromEntries(given) : given);
  if (!data) return null;
  if (!isUpload) return { ...data, chat_id: chat };
  const form = new FormData();
  form.set("chat_id", String(chat));
  for (const [key, value] of Object.entries(data)) {
    if (value instanceof File) form.set(key, value, value.name);
    else if (value !== undefined) form.set(key, String(value));
  }
  return form;
}
