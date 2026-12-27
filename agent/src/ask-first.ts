/** A step that is only a question to the user, and not something to do. */
const IS_A_QUESTION = /\?\s*$|^(please )?((tell|let) (me|us|kitefall)( know)?|say|decide|choose|pick|confirm|reply)\b|\b(bata(o|iye|do|na)?|kaho|chuno|tay kar)\b/i;

type Ending = { isDone: boolean; yourStep?: { text: string } | null };
/** Whether a job is about to give up over something the user could simply have been asked. */
export const isOnlyAQuestion = ({ isDone, yourStep }: Ending): boolean => !isDone && Boolean(yourStep && IS_A_QUESTION.test(yourStep.text.trim()));

export const ASK_FIRST = "Not finished yet: what is missing is only an answer from the user, and they can be asked. Ask it now with ask_user, in one short question that names the two or three best choices you found. Then go on from where you are. Don't start again.";

/** Commands that do nothing. They are sent when a page needs a moment. */
export const isOnlyWaiting = (command: string): boolean => /^\s*(:|true|sleep\s+[\d.]+|echo(\s+["']?[\w. -]*["']?)?)\s*$/.test(command);

const ENOUGH_TO_COMPARE = 4;
/** Notices when the same button was opened for one thing after another, only to compare them. More of the same rarely helps, and an answer does. */
export function createCompared() {
  let opened: Readonly<Record<string, readonly string[]>> = {};
  return (button: string, of: string): string => {
    if (!of || opened[button]?.includes(of)) return "";
    opened = { ...opened, [button]: [...(opened[button] ?? []), of] };
    return opened[button].length < ENOUGH_TO_COMPARE ? "" : `\nYou have opened “${button}” for ${opened[button].length} of them now. If you are only comparing and none of them fits, open no more: ask the user with ask_user which of these to take, or whether to change what they asked for.`;
  };
}
