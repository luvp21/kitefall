import type { FigureName } from "@/components/Figure";
import { SITE } from "./site";

export const VISIT_MINUTES = 30;
/** Each was done by the live version on the real website, checked, and timed. */
export const EXAMPLES = [
  { say: "Find the best night train from Delhi to Lucknow tomorrow with the 3AC price and free seats, and book it", short: "Find the best night train from Delhi to Lucknow tomorrow, and book it", back: "The train, its fare and free seats. Booking is left for your laptop" },
  { say: "Find a free beginner Python course on NPTEL that starts in January, with the last date to enroll", short: "Find a free Python course that starts in January, before I miss the last date", back: "The course, its start and last date. Enrolling is left for your laptop" },
] as const;

export const LOGIN_STEPS: { title: string; text: string; figure: FigureName; lines?: string[] }[] = [
  { title: "Install Kitefall", text: "Two lines in a terminal, on Ubuntu or a Mac. It lists what it adds and asks before it starts.", figure: "terminal", lines: [`git clone ${SITE.repo}`, "kitefall/install.sh"] },
  { title: "Give it your Chrome", text: "Add the side panel to Chrome and turn on “Use my signed-in Chrome” in it. Chrome asks you once, and you can turn it off whenever you like.", figure: "plug" },
  { title: "Send the same task", text: "It opens its own tab next to yours, on websites that already know you. You never tell it a password.", figure: "laptop" },
];
export const HERE_AND_THERE = [
  { task: "A train ticket", here: "Finds the train, its fare and free seats", there: "Fills in the booking, up to the payment page" },
  { task: "Shopping", here: "Picks the product, with its price and link", there: "Puts it in your own cart" },
  { task: "A letter or email", here: "Writes it, ready to copy", there: "Sends it from your account after your yes" },
  { task: "Your files", here: "Makes new ones for you to download", there: "Sorts your Downloads, and can undo it" },
];

type Row = { what: string; where: string; until: string };
export const DATA: { id: string; title: string; rows: Row[] }[] = [
  { id: "here", title: "While you try it here", rows: [
    { what: "What you type, and the pages it reads", where: "Our server, and Sarvam, whose models decide the next step", until: `Our copy is erased when your visit ends, after ${VISIT_MINUTES} minutes at most` },
    { what: "The files it makes", where: "A folder that only your visit can open", until: "Erased with the visit, so download what you want to keep" },
    { what: "Messages from your phone", where: "Telegram, then our server", until: "Ours go with the visit. The chat in Telegram stays until you delete it" },
    { what: "Your email, if you join the waitlist", where: "Our server, and a message to us in Telegram", until: "Until we have written to you" },
    { what: "Passwords, cards and ID numbers", where: "Nowhere. It doesn’t ask for them and never types them", until: "There is nothing to erase" },
  ] },
  { id: "laptop", title: "On your own laptop", rows: [
    { what: "Your logins", where: "They stay in your Chrome. Kitefall uses the website, not your password", until: "Turn it off in the side panel at any time" },
    { what: "Your other tabs", where: "Not read, unless you hand one over. It works in tabs it opened itself", until: "Its tabs sit in one group you can close" },
    { what: "Tasks, history and your details", where: "A folder on your laptop that only you can read", until: "Until you delete them in the app" },
    { what: "Pages and files a job reads", where: "Sarvam, to decide the next step", until: "Photos and scans are kept there for 45 days by default" },
  ] },
];
export const PROMISES = [
  { title: "It asks before anything final", text: "Sending, submitting, buying and deleting wait for your yes. The rule is in the code, so no website can talk it out of it." },
  { title: "It never pays", text: "At a payment page it stops, and the rest is yours." },
  { title: "You can check all this", text: "The source code is open to read, including the part that runs this page." },
];
