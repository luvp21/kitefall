/** Everyday Hinglish words that are not also English ones, so "do", "to" and "me" are left out. */
const HINGLISH = new Set("hai hain ho hoon ka ki ke ko se mein aur nahi nahin bhi wala wale wali karo karna kar karke karun banao bana banani dhundo dhundho dhoondo dedo chahiye mujhe mera meri mere kya kaise kab kaun yaar bhai kal aaj abhi raha rahi rahe kholo khol likho likh bhar bharo dekho dekh sabse achha accha pehle uska unka iska jaldi tak wo ye yeh kitna kitni kitne hoga hogi honge batao bolo bata agar lekin phir baje roz subah shaam raat liye saath andar kyun kahan thoda zyada chahta chahti sakta sakte paisa paise".split(" "));
const MARATHI = new Set("आहे आहेत मला माझा माझी माझे करा नाही पाहिजे आणि काय कसे शोध दे द्या".split(" "));
const ENOUGH = 2;
const SHARE = 0.2;

export const LANGUAGES = ["English", "Hinglish", "Tamil", "Telugu", "Kannada", "Malayalam", "Bengali", "Gujarati", "Punjabi", "Odia", "Marathi"] as const;
export type Language = (typeof LANGUAGES)[number];
const SCRIPTS: readonly (readonly [Language, RegExp])[] = [
  ["Tamil", /\p{Script=Tamil}/u], ["Telugu", /\p{Script=Telugu}/u], ["Kannada", /\p{Script=Kannada}/u], ["Malayalam", /\p{Script=Malayalam}/u],
  ["Bengali", /\p{Script=Bengali}/u], ["Gujarati", /\p{Script=Gujarati}/u], ["Punjabi", /\p{Script=Gurmukhi}/u], ["Odia", /\p{Script=Oriya}/u],
];
export const isLanguage = (value: unknown): value is Language => LANGUAGES.some((language) => language === value);

/**
 * The language to answer in: English, unless the user used another one. The script and Hinglish words settle it, as models kept
 * answering English messages in Hinglish. `guess` is the model's, and only counts for a language written in English letters.
 */
export function languageOf(said: string, guess: Language = "English"): Language {
  const words = said.replace(/https?:\/\/\S+/g, " ").toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  const byScript = SCRIPTS.find(([, script]) => words.some((word) => script.test(word)))?.[0];
  if (byScript) return byScript;
  if (words.some((word) => /\p{Script=Devanagari}/u.test(word))) return words.filter((word) => MARATHI.has(word)).length >= 1 ? "Marathi" : "Hinglish";
  const count = words.filter((word) => HINGLISH.has(word)).length;
  if (count >= ENOUGH || (words.length > 0 && count / words.length >= SHARE)) return "Hinglish";
  // One such word and the model agreeing is enough. Without any, it only thinks so because of the names in it.
  if (guess === "Hinglish") return count > 0 ? "Hinglish" : "English";
  return guess;
}

/** Whether a line can be read out as this language. Bulbul stumbles over a language that isn't in its own script. */
export function isWrittenIn(language: Language, line: string): boolean {
  if (language === "English") return !/[\p{Script=Devanagari}]/u.test(line) && !SCRIPTS.some(([, script]) => script.test(line));
  if (language === "Hinglish" || language === "Marathi") return /\p{Script=Devanagari}/u.test(line);
  return SCRIPTS.some(([name, script]) => name === language && script.test(line));
}
/** How a model has to write a line that is spoken. */
export const spokenRules = (language: Language) => ({
  English: "Write plain, friendly English, the way people talk. No Hindi words.",
  Hinglish: "Write casual Hinglish: Hindi words in Devanagari and English words in English letters.",
}[language as string] ?? `Write casual ${language} in its own script, with common English words in English letters.`);

/** Kitefall's own fixed lines. They exist in English and Hinglish, and everyone else reads the English one. */
export const inWords = (language: Language, english: string, hinglish: string) => (language === "Hinglish" ? hinglish : english);

/** "18 Jan – 9 Apr" and "18 Jan 2027 – 9 Apr 2027" are a stretch of time, so a comma would say something else. */
const DATE_RANGE = /(\b\d{1,2} [A-Z][a-z]{2,8}(?: \d{4})?)\s*[—–]\s*(?=\d{1,2} [A-Z][a-z]{2})/g;
/** A comma is easier on the eye and the ear than the long dashes models like. */
export const withoutDashes = (text: string) => text.replace(DATE_RANGE, "$1 to ").replace(/([.!?,:;])\s+[—–]\s+/g, "$1 ").replace(/\s+[—–]\s+/g, ", ").trim();
