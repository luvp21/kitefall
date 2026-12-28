import { z } from "zod";
import { languageOf } from "../../agent/src/language.ts";
import { type Helped, type Helper, reminderText } from "./helper.ts";
import type { Limit } from "./limits.ts";
import type { Presence } from "./presence.ts";
import { type Kept, type Laptop, type Store, KEPT_DAYS } from "./store.ts";
import type { Telegram } from "./telegram.ts";
import { isForNow, noteOf, toDrop } from "./words.ts";

const SECOND = 1000;
/** How long a laptop that seems to be on has to come for a message, before it counts as off. */
const GRACE_MS = 10_000;
/** Several messages forwarded at once get one answer. */
const GATHER_MS = 700;
export const MOST_KEPT = 100;
/** A laptop that is on speaks up itself. If it is still there this long after the time, it did. */
const RINGS_ITSELF_MS = 60_000;
/** Nobody wants to hear about this morning at night, only because the server was down. */
const TOO_LATE_MS = 60 * 60_000;
const DONE_BUTTON = "did";
/** "Ok" and "status" are the same for everyone, so a short English message doesn't change the language. */
const WORDS_THAT_TELL = 4;

const person = z.object({ id: z.number() });
const chat = z.object({ id: z.number(), type: z.string() });
const update = z.looseObject({
  update_id: z.number(),
  message: z.looseObject({ date: z.number(), from: person, chat, text: z.string().optional(), caption: z.string().optional() }).optional(),
  callback_query: z.looseObject({ id: z.string(), from: person, data: z.string().optional(), message: z.looseObject({ chat }).optional() }).optional(),
});
type Update = z.infer<typeof update>;
type Options = { store: Store; telegram: Telegram; presence: Presence; strangers: Limit; /** Does what needs no laptop. Without it, everything waits. */ helper?: Pick<Helper, "take">; now?: () => number; graceMs?: number; gatherMs?: number };

/** Sorts what arrives from Telegram: to the laptop if it is on, and otherwise into what waits for it. */
export function createDesk({ store, telegram, presence, strangers, helper, now = Date.now, graceMs = GRACE_MS, gatherMs = GATHER_MS }: Options) {
  let timers: ReadonlyMap<string, NodeJS.Timeout> = new Map();
  let turns: ReadonlyMap<string, Promise<void>> = new Map();
  const failed = (what: string) => (cause: Error) => console.error(`${what}:`, cause.message);
  const say = (chatId: number, text: string) => void telegram.call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML" }).catch(failed("A message was not sent"));
  const nod = (id: string, text?: string) => void telegram.call("answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) }).catch(() => { /* It only stops the button's spinner, and Telegram forgets old ones. */ });

  /** One change of a laptop's note after the other. */
  function inTurn(laptop: string, work: () => Promise<void>): Promise<void> {
    const mine = (turns.get(laptop) ?? Promise.resolve()).then(work).catch(failed("The list of what waits was not updated"));
    turns = new Map(turns).set(laptop, mine);
    void mine.then(() => { if (turns.get(laptop) === mine) turns = new Map([...turns].filter(([id]) => id !== laptop)); });
    return mine;
  }
  const takeAway = async (note: number, chatId: number) => { await telegram.call("deleteMessage", { chat_id: chatId, message_id: note }).catch(() => { /* The user may have deleted it. */ }); };

  /** What was looked at while the laptop is off, so nothing is answered twice. */
  let looked: ReadonlyMap<string, ReadonlyMap<number, Helped | null>> = new Map();
  /** Does what it can without the laptop. Returns how the rest is listed, and whether anything was answered. */
  async function helpOut(laptop: Laptop): Promise<{ labels: ReadonlyMap<number, string>; hasAnswered: boolean }> {
    const kept = store.kept(laptop.id);
    const before = looked.get(laptop.id) ?? new Map<number, Helped | null>();
    let seen: ReadonlyMap<number, Helped | null> = new Map([...before].filter(([id]) => kept.some((item) => item.id === id)));
    const answers: string[] = [];
    for (const item of helper ? kept.filter(({ id }) => !seen.has(id)) : []) {
      if (presence.isHere(laptop.id)) break;
      const helped = await helper!.take(laptop, item).catch((cause) => { failed("A message waits, as nobody could look at it")(cause); return null; });
      seen = new Map(seen).set(item.id, helped);
      if (helped?.isDone) store.drop(laptop.id, [item.id]);
      if (helped?.say) answers.push(helped.say);
    }
    looked = new Map(looked).set(laptop.id, seen);
    if (answers.length > 0) await telegram.call("sendMessage", { chat_id: laptop.person, text: answers.join("\n\n") });
    return { labels: new Map([...seen].flatMap(([id, helped]) => (helped?.label ? [[id, helped.label] as const] : []))), hasAnswered: answers.length > 0 };
  }

  /** The list always is the last message, so an earlier one goes away. */
  const showNote = (id: string) => inTurn(id, async () => {
    const laptop = store.byId(id);
    if (laptop?.person == null || presence.isHere(id)) return;
    const { person: owner, note, isHinglish } = laptop;
    const { labels, hasAnswered } = await helpOut(laptop);
    if (presence.isHere(id)) return;
    const kept = store.kept(id);
    // Something came in while the last one was answered. It gets its own turn right after this.
    if (helper && kept.some((item) => !looked.get(id)?.has(item.id))) { if (hasAnswered && note !== null) { store.setNote(id, null); await takeAway(note, owner); } return; }
    // It was all settled here, so there is no list to show.
    if (hasAnswered && kept.length === 0) { store.setNote(id, null); if (note !== null) await takeAway(note, owner); return; }
    store.drop(id, kept.filter((item) => isForNow(item.update)).map((item) => item.id));
    const { message_id: sent } = z.object({ message_id: z.number() }).parse(await telegram.call("sendMessage", { chat_id: owner, parse_mode: "HTML", ...noteOf(kept.filter((item) => !isForNow(item.update)), isHinglish, labels) }));
    // It may have come back while this was on its way.
    const isLate = presence.isHere(id);
    store.setNote(id, isLate ? null : sent);
    for (const old of [note, isLate ? sent : null]) if (old !== null) await takeAway(old, owner);
  });
  /** The laptop is back, and tells the rest itself. */
  const hideNote = (id: string) => inTurn(id, async () => {
    const laptop = store.byId(id);
    if (laptop?.person == null || laptop.note === null) return;
    store.setNote(id, null);
    await takeAway(laptop.note, laptop.person);
  });

  /** Shows the list soon. Whatever asks again before that only moves it. */
  function noteSoon(laptop: string, afterMs: number, isStillOff: () => boolean) {
    clearTimeout(timers.get(laptop));
    const timer = setTimeout(() => {
      timers = new Map([...timers].filter(([id]) => id !== laptop));
      if (!isStillOff()) return;
      presence.left(laptop);
      void showNote(laptop);
    }, afterMs);
    timers = new Map(timers).set(laptop, timer);
  }
  function tellLaptop({ id }: Laptop) {
    if (!presence.isHere(id)) { noteSoon(id, gatherMs, () => !presence.isHere(id)); return; }
    const arrived = now();
    presence.wake(id);
    noteSoon(id, graceMs, () => !presence.hasSpokenSince(id, arrived));
  }

  function takeMessage({ update_id: id, message }: Update): () => void {
    const { from, chat: { type }, text = "", caption = "", date } = message!;
    if (type !== "private") return () => {};
    const [, code] = /^\/start\s+([\w-]{10,64})\s*$/.exec(text) ?? [];
    if (code) return connect(id, code, from.id, message!);
    const laptop = store.byPerson(from.id);
    if (!laptop) return () => { if (!strangers.take(String(from.id))) say(from.id, "I do things on your laptop, so I need one first. Install Kitefall there, then open the link it shows you."); };
    if (/^\/disconnect\b/.test(text)) {
      store.disconnect(laptop.id);
      return () => { presence.wake(laptop.id); say(from.id, "Your laptop is no longer connected, and everything that was waiting is deleted. To connect it again, open the link that Kitefall shows there."); };
    }
    if (/^\/start\b/.test(text)) return () => { presence.isHere(laptop.id) ? say(from.id, "Your laptop is connected. Send me what you need done.") : tellLaptop(laptop); };
    const language = languageOf(text || caption);
    if (language === "Hinglish" || (text || caption).trim().split(/\s+/).length >= WORDS_THAT_TELL) store.setHinglish(laptop.id, language === "Hinglish");
    if (store.count(laptop.id) >= MOST_KEPT) return () => say(from.id, `${MOST_KEPT} messages are waiting for your laptop already, so I didn’t keep this one.`);
    store.keep(laptop.id, { id, sentAt: date * SECOND, update: { update_id: id, message } });
    return () => tellLaptop(laptop);
  }

  /** The code is only shown on the laptop, so whoever has it may use that laptop. */
  function connect(id: number, code: string, who: number, message: object): () => void {
    const connected = store.connect(code, who);
    if (!connected) return () => { if (!strangers.take(String(who))) say(who, "This link doesn’t work any more. Kitefall shows a new one when you start it on your laptop."); };
    const { laptop, isMoved } = connected;
    // The laptop greets the user itself, and learns from this whose it is. The code is worth nothing to it.
    store.keep(laptop.id, { id, sentAt: now(), update: { update_id: id, message: { ...message, text: "/start" } } });
    return () => { presence.wake(laptop.id); if (isMoved) say(who, "You had another laptop connected. From now on, everything goes to this one."); };
  }

  function takePress({ update_id: id, callback_query: press }: Update): () => void {
    const { id: pressId, from, data = "", message } = press!;
    const laptop = store.byPerson(from.id);
    if (!laptop || message?.chat.id !== from.id) return () => nod(pressId);
    const [, ref, at] = new RegExp(`^${DONE_BUTTON}:(\\w[\\w-]*):(\\d+)$`).exec(data) ?? [];
    if (ref) {
      const isTicked = store.tick(laptop.id, ref, Number(at));
      return () => {
        nod(pressId, isTicked ? "Done" : "That one is gone already");
        const { message_id: shown } = message as { message_id?: number };
        if (shown) void telegram.call("editMessageReplyMarkup", { chat_id: from.id, message_id: shown, reply_markup: { inline_keyboard: [[{ text: "✓ Done", callback_data: "-" }]] } }).catch(() => { /* The answer was heard, and that is what counts. */ });
        if (isTicked && laptop.note !== null) void showNote(laptop.id);
      };
    }
    const ids = toDrop(data, store.kept(laptop.id));
    if (ids) {
      const isDropped = !presence.isHere(laptop.id) && store.drop(laptop.id, ids) > 0;
      return () => { nod(pressId, isDropped ? "Taken off the list" : "Your laptop has this already"); if (isDropped) void showNote(laptop.id); };
    }
    const isOn = presence.isHere(laptop.id);
    if (!isOn && isForNow({ callback_query: press })) return () => nod(pressId, "Your laptop is off. This works again when it’s on.");
    if (store.count(laptop.id) >= MOST_KEPT) return () => nod(pressId);
    store.keep(laptop.id, { id, sentAt: now(), update: { update_id: id, callback_query: press } });
    return () => { if (!isOn) nod(pressId, "Your laptop is off. It gets your answer when it’s on."); tellLaptop(laptop); };
  }

  return {
    /** Keeps them all, together with how far Telegram was read. Only then is anything said, and only then does Telegram forget them. */
    take(news: readonly unknown[]) {
      const effects = store.together(() => {
        const next = Math.max(store.next(), ...news.map((item: any) => Number(item?.update_id) + 1).filter(Number.isFinite));
        const made = news.flatMap((item) => {
          const { data } = update.safeParse(item);
          return data?.message ? [takeMessage(data)] : data?.callback_query ? [takePress(data)] : [];
        });
        store.setNext(next);
        return made;
      });
      for (const effect of effects) effect();
    },
    hideNote,
    /** Says what is due to whoever has no laptop on. */
    async remind() {
      for (const due of store.due()) {
        const laptop = store.byId(due.laptop);
        const isOn = presence.isHere(due.laptop);
        if (isOn && now() - due.at < RINGS_ITSELF_MS) continue;
        if (isOn || laptop?.person == null || now() - due.at > TOO_LATE_MS) { store.told(due); continue; }
        // Not heard means that it is tried again.
        const isHeard = await telegram.call("sendMessage", { chat_id: laptop.person, text: reminderText(due.title, laptop.isHinglish), reply_markup: { inline_keyboard: [[{ text: laptop.isHinglish ? "Ho gaya" : "Done", callback_data: `${DONE_BUTTON}:${due.ref}:${due.at}` }]] } }).then(() => true, (cause) => { failed("A reminder was not sent")(cause); return false; });
        if (isHeard) store.told(due);
      }
    },
    /** Clears what waited for too long, and says so. */
    sweep() { for (const { person: owner, count } of store.sweep()) say(owner, `Your laptop hasn’t been on for ${KEPT_DAYS} days, so I deleted ${count === 1 ? "a message that was" : `${count} messages that were`} waiting for it.`); },
    stop() { for (const timer of timers.values()) clearTimeout(timer); },
  };
}
export type Desk = ReturnType<typeof createDesk>;
