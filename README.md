# Kitefall

Let go of everything you've been putting off. Say it once, and Kitefall does up to four jobs at once on your own laptop. It
asks before anything final. When only you can finish something, it prepares the rest, leaves you one small step, and reminds you
each evening until it is done. It speaks English, and answers in Hinglish, Tamil or another of 11 languages when you use one.

Bigger jobs get a crew: helpers look things up side by side, one agent does the work, and another one checks the result against
what you asked before you see it. [How it works, and where the ideas come from](docs/crew.md).

It learns as you go. Say "from now on, keep notices to 5 lines" once and it sticks. When a job with your own files passes its check, the
method is kept for next time. You can see and remove everything it learned.

Can't get going? Work on it together for 25 minutes: Kitefall does the boring jobs, cuts yours into tiny moves, and saves every
question for the break.

Everything you put off hangs over you as a kite, and finishing it cuts the string. There are no points or streaks to lose, and
[the reasons are in the research](docs/why-kites.md).

A whole list to type into some website? Show it once. Type one row yourself while Kitefall watches, and it types the others, from a
sheet or from a photo of a handwritten register. In our own test, 21 students went into a practice site in 13 seconds.

A paper form? Take a photo, even a crooked one. Kitefall gives it back flat, clean and filled in, ready to print and sign.

A bill or a page of handwritten notes? Drop in a photo. Kitefall reads it, checks that the amounts add up and leaves you one step,
such as what to pay and by when. The day before the last date, it reminds you.

"When I next open YouTube, remind me about my assignment." It notices the moment, and has the first small step ready. Which sites you
open never leaves Chrome.

Something only you can do? At 7:58 it asks whether to call Mum now or message instead, with the number or the words ready.

- **`agent/`** runs on your Ubuntu laptop or Mac: it splits what you said into jobs, works in Chrome and a sandboxed folder, and keeps
  the history. Start with [its README](agent/README.md).
- **`studio/`** is the interface: the live board, the task history and the Chrome side panel.
- **`site/`** is the website, built with Next.js.
- **`web/`** and **`android/`** hold Bada Bhai, an earlier shopping advisor from the same project.

## Quick start

You need Ubuntu or macOS, Node.js 24, Google Chrome and a [Sarvam API key](https://indus.sarvam.ai/key-management). Ubuntu also needs Bubblewrap.

```bash
cp .env.example .env          # then add your SARVAM_API_KEY
(cd studio && npm install && npm run build)
cd agent && npm install && npm start
```

Open http://127.0.0.1:4747. If the page says Ubuntu is blocking the sandbox, follow
[Allow the sandbox](agent/README.md#allow-the-sandbox-ubuntu-only).

## The website

`site/` is a Next.js app: the landing page with a board that replays a real run, the showcase, the install guide and the safety
page.

```bash
cd site && npm install && npm run dev     # http://localhost:3000
```

Set `NEXT_PUBLIC_SITE_URL` to the public address when you build it, so shared links and the sitemap point to the right place.
