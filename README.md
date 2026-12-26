# Kitefall

Let go of everything you've been putting off. Most assistants give you something to use. Kitefall goes and does it, on your own
laptop: it types the marks into the website, fills in the form, sorts the folder, fills the cart. Say it once, and it does up to four
jobs side by side. It asks before anything final. When only you can finish something, it prepares the rest, leaves you one small step, and reminds you
each evening until it is done. It speaks English, and answers in Hinglish, Tamil or another of 11 languages when you use one.

Bigger jobs get a crew: helpers look things up side by side, one agent does the work, and another one checks the result against
what you asked before you see it. [How it works, and where the ideas come from](docs/crew.md).

It learns as you go. Say "from now on, keep notices to 5 lines" once and it sticks. When a job with your own files passes its check, the
method is kept for next time. You can see and remove everything it learned.

Can't get going? Work on it together for 25 minutes: Kitefall does the boring jobs, cuts yours into tiny moves, and saves every
question for the break.

Everything you put off hangs over you as a kite, and finishing it cuts the string. There are no points or streaks to lose, and
[the reasons are in the research](docs/why-kites.md).

A whole list to type into some website? Send it as a sheet or a photo of a handwritten register, and say where it goes. Kitefall types the
first row, asks you, and does the others in seconds. In our own test on a practice site, 22 students were in 48 seconds after one
message, with both questions answered at once. The 2 rows with mistakes came back with the reason. For a site that needs your own login, type one row yourself while it watches.

A Downloads folder you're scared to open? "Clean it up." Kitefall sorts the files by what they're for, deletes nothing, and can put it all back.

A paper form? Take a photo, even a crooked one. Kitefall gives it back flat, clean and filled in, ready to print and sign.

A bill or a page of handwritten notes? Drop in a photo. Kitefall reads it, checks that the amounts add up and leaves you one step,
such as what to pay and by when. The day before the last date, it reminds you.

"When I next open YouTube, remind me about my assignment." It notices the moment, and has the first small step ready. Which sites you
open never leaves Chrome.

Something only you can do? At 7:58 it asks whether to call Mum now or message instead, with the number or the words ready.

- **`agent/`** runs on your Ubuntu laptop or Mac: it splits what you said into jobs, works in Chrome and a sandboxed folder, and keeps
  the history. Start with [its README](agent/README.md).
- **`studio/`** is the interface: the live board, the task history and the Chrome side panel.
- **`server/`** receives what you send from your phone, also while the laptop is off, and passes it on. [Its README](server/README.md)
  says what it can and can't see.
- **`site/`** is the website, built with Next.js.
- **`web/`** and **`android/`** hold Bada Bhai, an earlier shopping advisor from the same project.

## Quick start

You need Ubuntu or macOS, and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/luvp21/bada-bhai kitefall && kitefall/install.sh
```

It lists what it will install and asks before it starts. Then type `kitefall`. The board opens at http://127.0.0.1:4747. Prefer to do it
yourself? [Every step by hand](agent/README.md#set-up-by-hand).

## The website

`site/` is a Next.js app: the landing page with a board that replays a real run, the showcase, the install guide and the safety
page.

```bash
cd site && npm install && npm run dev     # http://localhost:3000
```

Set `NEXT_PUBLIC_SITE_URL` to the public address when you build it, so shared links and the sitemap point to the right place.
