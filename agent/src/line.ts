import type { IncomingMessage, ServerResponse } from "node:http";

export type Incoming = { text: string; /** Only what they wrote themselves, if some of it was forwarded. Someone else's "my name is" is not theirs. */ own?: string; sentAt: number; /** Set if there is a photo or a file in it. */ hasFiles?: boolean; /** Called once it was dealt with, so it never comes again. */ settled?: () => Promise<void>; /** Set if a button was pressed: the question that button was under. */ about?: string; /** The message a pressed button is under. */ message?: number; /** Set for a "/word" from the menu, without its slash. */ command?: string; voice: () => Promise<{ audio: Buffer; type: string } | null>; /** Photos and documents that came with it. */ files: () => Promise<{ name: string; data: Buffer }[]> };
/** Buttons under a message. `about` names the question, so an old button can never answer a new one. */
export type Choices = { about: string; list: readonly { label: string; /** What pressing it says. */ say: string }[] };
export type Extras = { file?: { data: Buffer; type: "image/jpeg" | "audio/mpeg" }; choices?: Choices };
export type Button = { label: string; say: string };
/** One screen of Kitefall in the chat. Its buttons say where to go, or what to do. */
export type Page = { text: string; rows: readonly (readonly Button[])[] };
/** Where a message can be changed after it was sent, so a page can follow what is going on. */
export type Board = {
  /** Sends it, and returns its number for later. */
  post: (page: Page) => Promise<number | null>; change: (message: number, page: Page) => Promise<void>;
  postPicture: (data: Buffer, page: Page) => Promise<number | null>; changePicture: (message: number, data: Buffer, page: Page) => Promise<void>;
};
/** What the buttons of a page are about, as they belong to no question. */
export const PAGE = "page";
/** A chat with the user's phone, whichever app it is in. */
export type Line = {
  name: string; /** How long to rest between two looks for new messages. */ pauseMs: number;
  /** Set if a look for new messages can take long. Pages in the chat are then kept up to date on their own, this often. */ followsEveryMs?: number;
  /** The largest file it can send, if that is less than usual. */ maxDocumentBytes?: number;
  /** When the laptop was last opened. What was sent before that waited for it, however short that was. */ awakeSince?: () => number;
  poll: () => Promise<Incoming[]>; send: (text: string, extras?: Extras) => Promise<void>;
  /** Only where messages can be changed. */ board?: Board;
  /** Only where files can be sent as they are. */ sendDocument?: (name: string, data: Buffer) => Promise<void>;
  stop: () => void;
};
/** A WhatsApp service, which can only be sent a picture by giving it a link. */
export type LinkLine = { poll: () => Promise<Incoming[]>; send: (text: string, mediaUrl?: string) => Promise<void>; /** Set if it also takes documents that way. */ takesDocuments?: boolean };
/** One path that can be reached from outside, through the tunnel. */
export type Door = { path: string; handle: (request: IncomingMessage, response: ServerResponse) => Promise<void> };

export const MAX_VOICE_BYTES = 8_000_000;
/** WhatsApp gives photos no name, so this is what they are called here. */
const FILE_NAMES: Record<string, string> = { "image/jpeg": "Photo from my phone.jpg", "image/png": "Picture from my phone.png", "image/webp": "Picture from my phone.webp", "application/pdf": "Document from my phone.pdf" };
export const plainType = (type: string) => type.split(";")[0].trim();
export const nameFor = (type: string): string | undefined => FILE_NAMES[plainType(type)];

/** The user's own number, the only one that can give Kitefall work. */
export function readOwnNumber(own: string): string {
  const number = own.replace(/[\s-]/g, "");
  if (!/^\+\d{8,15}$/.test(number)) throw new Error("Write KITEFALL_PHONE with its country code, such as +91…");
  return number;
}
