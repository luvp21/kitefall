const COMMON_HINGLISH = /\b(hai|hain|ho|hu|hoon|ka|ki|ke|ko|se|mein|mai|main|mujhe|muje|bhai|nahi|nahin|nhi|kya|kyu|chahiye|lena|lene|liye|wala|wali|raha|rahi|aur|abhi|purana|roz|kal|aaj|kaam|paas|sirf|bas|haan|kharab|toot|gaya|thoda|jaldi)\b/i;
const NON_LATIN_LETTER = /[^\p{Script=Latin}\P{L}]/u;

export const isHinglish = (text: string) => !NON_LATIN_LETTER.test(text) && COMMON_HINGLISH.test(text);

/** Describes the language Bada Bhai should answer in, based on what the shopper has typed so far. */
export function replyLanguage(messages: ReadonlyArray<{ role: string; content: string }>): string {
  const typed = messages.filter(({ role }) => role === "user").map(({ content }) => content);
  if (NON_LATIN_LETTER.test(typed.at(-1) ?? "")) return "the same language and script as the shopper's last message";
  if (typed.some(isHinglish)) return "Hinglish, meaning casual Hindi in Latin letters";
  return "simple Indian English";
}
