import type { Pattern } from "@/components/Kite";

/** Things people put off, to cut loose at the end of the page. Places are parts of the area, in percent. */
export const KITES: { name: string; putOff: string; pattern: Pattern; size: number; x: number; y: number }[] = [
  { name: "Passport renewal", putOff: "5 months", pattern: "chevrons", size: 116, x: 16, y: 34 },
  { name: "Résumé update", putOff: "3 weeks", pattern: "eyes", size: 88, x: 38, y: 62 },
  { name: "Dentist appointment", putOff: "2 months", pattern: "moon", size: 104, x: 63, y: 30 },
  { name: "Photo backup", putOff: "10 months", pattern: "half", size: 124, x: 85, y: 56 },
];
/** What Kitefall does about the parts that only the user can do. */
export const TOGETHER = [
  { id: "ring", title: "It asks two minutes early", text: "Say “call Mum at 8”. At 7:58 it asks whether to call now or send a message, then helps you do it." },
  { id: "lift", title: "Small moves, one at a time", text: "Get me started cuts your step into tiny ones. Stuck? Say what’s in the way, and the move gets smaller." },
  { id: "tandem", title: "25 minutes, both working", text: "Pick your one job. Kitefall takes the rest and saves its questions for your break." },
] as const;
export const RULES = [
  { name: "Does on its own", what: "Searches, reads pages, fills in forms, runs commands and writes files in one folder." },
  { name: "Asks you first", what: "Submits, sends, buys, deletes, or ticks “I agree”." },
  { name: "Leaves to you", what: "Passwords, card details and ID numbers. It never types them." },
];
export const QUESTIONS = [
  { ask: "What do I need?", answer: "A laptop with Ubuntu or macOS, Google Chrome, Node.js 24 and a Sarvam API key." },
  { ask: "Which languages can I speak?", answer: "English, Hindi or Hinglish, and nine more Indian languages, typed or as a voice note of up to 2 minutes. It answers in the one you used." },
  { ask: "Does anyone check its work?", answer: "Files and bigger jobs are opened by a second agent that didn’t make them. It compares them with what you asked, and sends mistakes back." },
  { ask: "Does it remember how I like things?", answer: "Say “from now on” and it does. It learns habits only from your own words, never from a website, and you can remove each one." },
  { ask: "Does it use my everyday Chrome?", answer: "Jobs run in a separate Chrome profile. Your own tabs are off limits until you hand one over from the side panel." },
  { ask: "Can it catch me when I drift off?", answer: "Yes. Say “when I next open YouTube, remind me about my assignment”. It asks at that moment, with a small first step ready." },
  { ask: "Can it read a photo or a scan?", answer: "Yes, print and handwriting, in 22 Indian languages and English. Hand it a photo of a bill and it finds the amount and the last date." },
  { ask: "Can it type a whole list into a website?", answer: "Yes. Type one row yourself while it watches, check what it understood, and it types the rest. The list can be a sheet or a photo of a handwritten one." },
  { ask: "Can it fill in a paper form?", answer: "Yes. Take a photo and it gives you a clean, filled-in PDF. ID numbers and the signature are left for you to write by hand." },
  { ask: "What leaves my laptop?", answer: "Your voice, and the pages and files it reads, go to Sarvam to decide the next step. Sarvam keeps photos and scans for 45 days by default. Your history stays with you." },
  { ask: "Is it finished?", answer: "No, it’s an early version that you build from source. Check its answers before you rely on them." },
];
