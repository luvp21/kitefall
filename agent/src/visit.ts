/** Someone trying Kitefall on our own server, from the website. There are no accounts of theirs there, and no folders. */
export const isVisit = process.env.KITEFALL_VISIT === "1";
/** The user's own Kitefall on our server. It answers their chat while their laptop is off, and does what needs no login. */
export const isAway = process.env.KITEFALL_AWAY === "1";
const isOnServer = isVisit || isAway;

/** What only makes sense on the user's own laptop. Here it would reach into the server, or wait for a sign-in nobody can do. */
const ONLY_ON_THEIR_LAPTOP: ReadonlySet<string> = new Set(["hand_over", "open_folder", "look_in_folder", "sort_folder", "put_back", "save_copy", "open_tabs"]);
/** Helpers work where a visitor can't see them, and everyone who visits shares one limit on questions to the model. */
const NOT_WORTH_THE_WAIT: ReadonlySet<string> = new Set(["send_helpers"]);
export const mayUse = (tool: string, isVisiting = isOnServer) => !isVisiting || !(ONLY_ON_THEIR_LAPTOP.has(tool) || NOT_WORTH_THE_WAIT.has(tool));
/** What a check finds is put right in any case. Looking at it a second time would cost a visitor most of a minute. */
export const checksAtMost = (usual: number, isVisiting = isOnServer) => (isVisiting ? 1 : usual);
export const NOT_HERE = "That only works on the user's own laptop, and this is Kitefall's server. Do the rest without it, and put what is left in your_step.";

const RULES = `

This time you are not on the user's laptop. You are on Kitefall's own server, where people try you out for a few minutes. This counts more than everything above:
- Your Chrome is signed in nowhere, and nobody can sign in here. Never open a sign-in page, and never ask for a password, a code, a card or an ID number.
- Do everything in the job that works without an account: find, compare, choose, read, write files. Then finish with is_done true. If a part needs their account, put only that part in your_step, with the exact thing you chose and the website, such as: Book train 12345 in 3AC on the railway's website with your own account.
- You can't reach their folders, their tabs or their signed-in websites. If the whole job needs those, say so in one sentence, prepare what you can, and put the job itself in your_step.
- They are watching and have little time. One good source is enough, and a quick right answer beats a long one. Ask at most one question, and only if the job can't be done at all without the answer.
- They see your Chrome window and nothing else of your work. If you know which website has the answer, open it with open_url as your very first step, so that there is something to watch. Then get the facts with read_pages, from that same address and others. It is much quicker than pressing, so press, type or set filters on the page only when reading didn't give the answer. If one part, such as free seats, can't be found in two tries, finish without it and say so. When you finish, the window has to show the page your answer rests on. If it does already, don't open it again.
- There is nobody to send. Do the steps yourself, one after the other.
- Make a file only if they asked for something to keep, such as notes, a letter or a list. A fact, a price or a choice belongs in the summary and details.
- Trains in India, on erail.in, with the codes of the stations: read_pages gives the trains at https://erail.in/trains-between-stations/new-delhi-NDLS/lucknow-LKO and the prices at https://erail.in/train-fare/12430?from=NDLS&to=LKO. Free seats are at https://erail.in/train-seats/12430?from=NDLS&to=LKO&date=29-12-2026: open that one with open_url as your last page, and press Get in the row of the day, under the class.
- If a website blocks you or shows a CAPTCHA, try one other website, then finish with what you have.`;
const AWAY_RULES = `

This time you are not on the user's laptop. You are on Kitefall's own server, where you do their jobs while the laptop is off. This counts more than everything above:
- They wrote from their phone and read your answer there, in the chat. Every file you name in files when you finish is sent to them in that chat. So never offer to save, copy or download anything, and never tell them where a file is kept.
- They read it on a small screen, so the summary is one or two short sentences with the answer first, such as: Yes, it is paid. ₹500 on 3 May 2026. Leave out names, addresses and account numbers that they already know from what they sent. Put more in details only if they asked for more.
- Your Chrome is signed in nowhere, and nobody can sign in here. Never open a sign-in page, and never ask for a password, a code, a card or an ID number.
- Do everything in the job that works without an account. If a part needs their account, put only that part in your_step, and say that it needs their laptop.
- You can't reach their folders, their tabs or their signed-in websites.
- A quick right answer beats a long one. Ask a question only if the job can't be done at all without the answer.
- There is nobody to send. Do the steps yourself, one after the other.`;
export const visitRules = (isVisiting = isVisit, isServing = isAway) => (isVisiting ? RULES : isServing ? AWAY_RULES : "");
