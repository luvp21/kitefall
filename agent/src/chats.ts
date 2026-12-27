import type { Phone } from "./phone.ts";
import type { Source, Task } from "./tasks.ts";

/** The chats on the user's phone, such as Telegram and WhatsApp. Each one tells about the jobs that were sent there. The first is the main one. */
export function createChats(chats: readonly { from: Source; phone: Phone }[]) {
  /** Where they wrote last. Whatever belongs to no chat, such as a reminder, goes there. */
  const inUse = (): Phone | undefined => chats.reduce<Phone | undefined>((best, { phone }) => (best && best.heardAt() >= phone.heardAt() ? best : phone), undefined);
  return {
    inUse,
    of: (from: Source): Phone | undefined => chats.find((chat) => chat.from === from)?.phone ?? inUse(),
    names: chats.map(({ phone }) => phone.name).join(" and ") || null,
    review: (list: readonly Task[]) => { for (const { phone } of chats) phone.review(list); },
    unring: () => { for (const { phone } of chats) phone.unring(); },
    start: () => { for (const { phone } of chats) phone.start(); },
    stop: () => { for (const { phone } of chats) phone.stop(); },
  };
}
