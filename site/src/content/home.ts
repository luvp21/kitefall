import type { Pattern } from "@/components/Kite";

/** Things people put off, to cut loose on the first screen. `at` is a place on the line in percent, and the longer something hung the more it weighs. */
export const KITES: { name: string; putOff: string; pattern: Pattern; size: number; at: number; weight: number }[] = [
  { name: "Passport", putOff: "5 months", pattern: "chevrons", size: 84, at: 14, weight: 1.8 },
  { name: "Résumé", putOff: "3 weeks", pattern: "eyes", size: 60, at: 38, weight: 1.3 },
  { name: "Dentist", putOff: "2 months", pattern: "moon", size: 72, at: 62, weight: 1.6 },
  { name: "Photo backup", putOff: "10 months", pattern: "half", size: 92, at: 86, weight: 2 },
];
/** Work that ends with the work done, not with some text about it. */
export const CHORES = [
  { say: "Enter these marks on the college site", done: "It types the first row and asks you. Then it does the rest in seconds, and tells you which rows the site refused, and why." },
  { say: "Clean up my Downloads", done: "It sorts the files into folders by what they’re for. Nothing is deleted, and you can have it all put back." },
  { say: "Fill in the internship form", done: "It fills the page with your saved details, and waits for your yes before it’s sent." },
  { say: "Put my monthly things in the Amazon cart", done: "It finds them, fills the cart and stops there. Paying is up to you." },
];
export const RULES = [
  { name: "Does on its own", what: "Searches, reads pages, fills in forms, and works on files in its own folder." },
  { name: "Asks you first", what: "Submits, sends, buys, deletes, ticks “I agree”, or opens your other folders." },
  { name: "Leaves to you", what: "Passwords, payments, card details and ID numbers. It never types them." },
];
export const QUESTIONS = [
  { ask: "What do I need?", answer: "A laptop with Ubuntu or macOS and a Sarvam API key. One command installs the rest, and shows you what it adds before it starts." },
  { ask: "Which languages can I use?", answer: "English, Hindi or Hinglish, and nine more Indian languages, typed or as a voice note. It answers in the one you used, and reads photos and scans in 22 Indian languages." },
  { ask: "Why Telegram and not WhatsApp?", answer: "Meta doesn’t let assistants like this one work on WhatsApp in India. On Telegram you send it messages, photos and files the same way." },
  { ask: "What about the things only I can do?", answer: "It gets everything ready and leaves you one small step. Can’t get going? It cuts that step into tiny ones, or works next to you for 25 minutes and keeps its questions for the break." },
  { ask: "Does anyone check its work?", answer: "Files and bigger jobs are opened by a second agent that didn’t make them. It compares them with what you asked, and sends mistakes back." },
  { ask: "What does it remember about me?", answer: "Who you are, who your people are, what you use and how you write, from your own words only. If something is missing, it asks once and keeps the answer. You can see each thing with the sentence it came from, remove it, or switch the remembering off. Passwords, cards and ID numbers are never kept." },
  { ask: "What leaves my laptop?", answer: "The pages and files a job reads, what it knows about you, and your voice, go to Sarvam to decide the next step. Photos and scans are kept there for 45 days by default. Messages from your phone pass through Telegram and the Kitefall server, which deletes each one once your laptop has it." },
  { ask: "Is it finished?", answer: "No, it’s an early version. Check its answers before you rely on them." },
];
