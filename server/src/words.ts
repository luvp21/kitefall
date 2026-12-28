import type { Kept } from "./store.ts";

const MOST_LISTED = 10;
const LONGEST = 70;
const DROP = "drop";
const PER_ROW = 5;

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const shorten = (text: string) => { const line = [...text.replace(/\s+/g, " ").trim()]; return line.length > LONGEST ? `${line.slice(0, LONGEST - 1).join("").trimEnd()}…` : line.join(""); };
const lengthOf = (seconds = 0) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Only means something while the laptop is on, such as a menu, or a button of one. */
export function isForNow({ message, callback_query: press }: Kept["update"]): boolean {
  if (press) return /^(page:|-$)/.test(press.data ?? "");
  return /^\/\w/.test(message?.text ?? "") || /^\s*status\s*[?.!]*\s*$/i.test(message?.text ?? "");
}

function labelOf({ message = {}, callback_query: press }: Kept["update"]): string {
  if (press) {
    const label = press.message?.reply_markup?.inline_keyboard?.flat().find((item: any) => item.callback_data === press.data)?.text;
    return `Your answer: ${label ?? "a button"}`;
  }
  if (message.voice || message.audio) return `Voice note, ${lengthOf((message.voice ?? message.audio).duration)}`;
  const file = message.photo ? "Photo" : message.document?.file_name ?? (message.document ? "Document" : "");
  return [file, message.text ?? message.caption].filter(Boolean).join(": ") || "Message";
}

/** Photos that were sent together are one thing. */
function inGroups(kept: readonly Kept[]): { ids: number[]; label: string }[] {
  const groups = Map.groupBy(kept, ({ id, update }) => update.message?.media_group_id ?? id);
  return [...groups.values()].map((items) => {
    const labels = items.map(({ update }) => labelOf(update));
    const said = labels.find((label) => label.includes(": ")) ?? labels[0];
    return { ids: items.map(({ id }) => id), label: items.length > 1 ? `${items.length} files, ${said}` : said };
  });
}

/** What the chat shows while the laptop is off: everything that waits, each with a button to take it off the list. */
export function noteOf(kept: readonly Kept[], isHinglish: boolean, labels: ReadonlyMap<number, string> = new Map()): { text: string; reply_markup?: object } {
  const say = (english: string, hinglish: string) => (isHinglish ? hinglish : english);
  const groups = inGroups(kept).map((group) => ({ ...group, label: labels.get(group.ids[0]) ?? group.label }));
  if (groups.length === 0) return { text: say("💤 Your laptop is off, and nothing is waiting for it.\nSend me something, and it starts when the laptop is on.", "💤 Laptop band hai, aur uske liye kuch baaki nahi hai.\nKuch bhejo, laptop khulte hi shuru ho jaayega.") };
  const listed = groups.slice(0, MOST_LISTED);
  const more = groups.length - listed.length;
  const lines = listed.map(({ label }, index) => `${index + 1}. ${escaped(shorten(label))}`);
  const buttons = listed.map(({ ids }, index) => ({ text: `✕ ${index + 1}`, callback_data: `${DROP}:${ids[0]}` }));
  return {
    text: [`💤 <b>${say("Your laptop is off. I’m keeping this for it:", "Laptop band hai. Ye sab uske liye rakha hai:")}</b>`, ...lines, ...(more > 0 ? [say(`and ${more} more`, `aur ${more}`)] : []), "",
      ...(labels.size > 0 && [...labels.values()].some((label) => label.startsWith("⏰")) ? [say("I remind you here at that time, also if the laptop stays off.", "Us time par yahin yaad dila dunga, laptop band ho tab bhi.")] : []),
      say("It starts as soon as the laptop is on. Press ✕ to take something off.", "Laptop khulte hi shuru ho jaayega. Kuch hataana ho to ✕ dabao.")].join("\n"),
    reply_markup: { inline_keyboard: Array.from({ length: Math.ceil(buttons.length / PER_ROW) }, (_, row) => buttons.slice(row * PER_ROW, (row + 1) * PER_ROW)) },
  };
}

/** The messages a pressed ✕ stands for: the one it names, and those that were sent together with it. */
export function toDrop(data: string, kept: readonly Kept[]): readonly number[] | null {
  const id = new RegExp(`^${DROP}:(\\d+)$`).exec(data)?.[1];
  return id === undefined ? null : inGroups(kept).find(({ ids }) => ids.includes(Number(id)))?.ids ?? [];
}
