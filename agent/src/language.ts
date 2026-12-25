/** Everyday Hinglish words that are not also English ones, so "do", "to" and "me" are left out. */
const HINGLISH = new Set("hai hain ho hoon ka ki ke ko se mein aur nahi nahin bhi wala wale wali karo karna kar karke karun banao bana banani dhundo dhundho dhoondo dedo chahiye mujhe mera meri mere kya kaise kab kaun yaar bhai kal aaj abhi raha rahi rahe kholo khol likho likh bhar bharo dekho dekh sabse achha accha pehle uska unka iska jaldi tak wo ye yeh".split(" "));
const ENOUGH = 2;
const SHARE = 0.2;

export type Language = "English" | "Hinglish" | "the language of the task, in English letters";

/** The language to answer in, from the user's own words. Left to the model, English messages kept getting Hinglish answers. */
export function languageOf(said: string): Language {
  const words = said.replace(/https?:\/\/\S+/g, " ").toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  if (words.some((word) => /\p{Script=Devanagari}/u.test(word))) return "Hinglish";
  const count = words.filter((word) => HINGLISH.has(word)).length;
  if (count >= ENOUGH || (words.length > 0 && count / words.length >= SHARE)) return "Hinglish";
  return words.every((word) => /^[a-zà-ÿ]+$/.test(word)) ? "English" : "the language of the task, in English letters";
}

/** A comma is easier on the eye and the ear than the long dashes models like. */
export const withoutDashes = (text: string) => text.replace(/\s+[—–]\s+/g, ", ").trim();
