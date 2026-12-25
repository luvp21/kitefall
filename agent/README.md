# Kitefall agent

Hand over your pending work in one message or voice note. Kitefall splits it into jobs and does up to four at once on
your laptop, in Chrome and in a work folder. It asks before anything is submitted, sent, bought or deleted.

It is an early version for Ubuntu and macOS.

## Set up

1. Install Node.js 24 or later, and Google Chrome. On Ubuntu also install Bubblewrap (`sudo apt install bubblewrap`); a Mac has its own
   sandbox and needs nothing more.
2. In the project root, copy `.env.example` to `.env` and add your `SARVAM_API_KEY`. `SERPAPI_API_KEY` is optional and adds
   Google search and Indian prices.
3. Build the app and the side panel, then start the agent:

   ```bash
   (cd studio && npm install && npm run build)
   cd agent && npm install && npm start
   ```

4. Open http://127.0.0.1:4747

### Allow the sandbox (Ubuntu only)

Ubuntu 24.04 and later stop ordinary programs from making sandboxes, so commands and files won't work until you allow
Bubblewrap once. This uses the rule Ubuntu ships for it, which also keeps programs inside the sandbox from gaining extra
powers:

```bash
sudo apt install apparmor-profiles
sudo cp /usr/share/apparmor/extra-profiles/bwrap-userns-restrict /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict
```

Restart Kitefall afterwards. To undo it, run `sudo apparmor_parser -R /etc/apparmor.d/bwrap-userns-restrict` and delete that
file.

### Add the document and video tools

These let Kitefall read PDFs and Office files, make slides, reports and charts, and take notes from YouTube lectures. You need
[uv](https://docs.astral.sh/uv), LibreOffice and ffmpeg. About 400 MB goes into `~/.kitefall/toolbox`.

```bash
sudo apt install libreoffice poppler-utils ffmpeg     # Ubuntu
npm run tools
```

```bash
brew install uv poppler ffmpeg                        # Mac, with Homebrew
brew install --cask libreoffice
npm run tools
```

### What is different on a Mac

- Commands run in macOS's own sandbox. It gives them the work folder and system programs, but no internet, home folder, keychain,
  clipboard or other apps. Unlike on Ubuntu, a command can't start a small web server and talk to it, and there is no memory limit.
- Word files are shown on the board as usual, but Kitefall can't turn them into PDFs for you.
- macOS asks once whether your terminal may use the microphone. Kitefall needs that, and ffmpeg, to hear you when it asks what is in the way.
- `Alt` is the `Option` key.
- Chrome windows are placed for a 1440 × 860 screen. For another size, add `KITEFALL_SCREEN=1728x1080` to `.env`.

### Teach it something new

- **Skills:** put a folder with a `SKILL.md` in `~/.kitefall/skills`. It is the open [Agent Skills](https://agentskills.io) format, so
  skills made for other agents can work here too. `agent/skills` has the built-in ones: forms, letters, decisions, calls and visits, trips, learning,
  study notes, slides and data reports.
- **Plugins:** Kitefall can use [MCP](https://modelcontextprotocol.io) servers. List them in `~/.kitefall/plugins.json`, in the format other apps
  use, then restart:

  ```json
  { "mcpServers": { "name": { "command": "npx", "args": ["-y", "some-mcp-server"] }, "other": { "url": "https://example.com/mcp" } } }
  ```

  Plugins run outside the sandbox with whatever access you give them, so add only ones you trust. Kitefall asks before it uses
  any plugin tool that isn't marked as only reading.

### What only you can do

Kitefall can't call your dentist or sign a letter. It gets the number, timings, papers and words ready, and leaves you one small step.
The job says "Your turn" until you tick it, and never counts as done before that. Open steps come up once a day, at 7 pm
unless you change it on the You page. On WhatsApp, answer *1 ho gaya*.

Save your name, address and college on the **You** page and forms fill themselves. These stay in `~/.kitefall/details.json`, readable
only by you, and are sent to Sarvam only for a job that needs them. Contact details and full addresses are never put into a web address or a search. Passwords, cards and ID
numbers are refused.

### Learn something

*Karpathy se AI/ML seekhna hai. Unke 5 beginner videos order mein khol do, aur pehle wale ke notes bana do.*

- **It picks and orders them.** Kitefall looks through YouTube, the teacher's own channel and playlists, checks what each video expects you to
  know already, and puts them in an order where each one needs only what came before it.
- **They open in your own browser**, as tabs in that order. The first tab is a numbered list, where you tick off what you have watched.
- **Notes come with links.** Every chapter gets a heading that opens the video at that moment, and there are questions to test yourself at the end.
  English videos are read from their captions, in seconds. Others are listened to by Sarvam, up to two hours.

The same works for anything you want opened: laptops, listings, articles. Links that came from a search or from you open straight away. For any other
link Kitefall asks first, so a website can't choose what opens in the browser you are signed in to. While you work on something together,
nothing opens by itself, and the list waits on the board.

### Work on it together

Press **Work on it together**, pick 10, 25 or 50 minutes, and say your whole pile in one go. Kitefall takes the boring jobs and does them side by side. You
get the one that only you can do, cut into tiny moves.

- **While you work, nothing interrupts you.** Jobs don't stop at their first question: they do everything else, then ask once at the end. Those
  questions, and every yes, are saved for the break, on the board and on WhatsApp.
- **The break is when you decide.** After the time is up, or as soon as both sides are finished, you get five minutes to say yes or no.
- **At the end** you see how many jobs came off your pile and how long they had been put off. What you didn't finish stays on your list.

It never says yes for you, however long you are busy. A session ends if Kitefall is restarted, but its jobs stay in your history.

### Get me started

Starting is the hard part. Press **Get me started** on a step that is left for you, or say what you can't begin: *resume bhejna hai, shuru nahi ho
raha*. Kitefall cuts it into two to four tiny moves, the first about a minute long, and stays with you by voice. Your kite climbs with each one.

Stuck? Press **I'm stuck** and say why, or tap a reason:

- Too big, unclear, awkward or boring: the move is replaced by a smaller one, with the exact words if you need them.
- *Tum kar do*: Kitefall takes the job, and still asks before anything final.
- Not now: it goes quiet and brings the move back later.

If the laptop is quiet for longer than the move should take, it asks once what is in the way, then waits for you. It never scolds, counts slips or looks at
which websites you open.

The microphone is on only while the board asks "What's in the way?" or a reminder asks its question, for 15 seconds at most. A silent room is never sent anywhere, and muting Kitefall keeps
the microphone off. Your answer goes to Sarvam. On Ubuntu, noticing a quiet laptop needs GNOME, its usual desktop.

### Your sky

Everything you put off is a kite hanging over you, and the longer you have put it off, the bigger it gets. Finish it and it's cut loose. The
kite falls, Kitefall tells you how long it hung and how little it took, and it's yours to keep on the **Sky** page.

- Orange kites are the ones you cut yourself, and plain paper ones are Kitefall's. The first one after three or more quiet days is gold.
- **Easiest one to cut** picks the shortest thing left for you and gets you started on it.
- Pick how many you want to cut this week, and your own treat for it. It's optional.
- No points, ranks or streaks, and nothing is ever taken away. Jobs that run by themselves on a schedule don't count.
- While you work on it together, Kitefall's kites wait for the break. Mute Kitefall and nothing is said out loud.

[Why it works this way](../docs/why-kites.md), with the studies behind it.

### Do it later, or every day

Say when: "aaj raat 11 baje", "kal subah 9 baje" or "roz raat 8 baje". Jobs for later are listed on the Tasks page and start by themselves while
Kitefall is running. A one-time job that was missed starts the next time you open it.

### Reminders that help you do it

Say anything you have to do yourself: "8 baje Mumma ko call karna hai", "roz raat 9 baje dawai leni hai" or "10 minute baad gas band karni hai".
At 7:58, two minutes early, Kitefall asks out loud, in a pop-up, on the board and on WhatsApp if you use it: call now, or message?

- **Call now** shows a code. Scan it with your phone and the number is ready to dial. Kitefall asks for a number once and keeps it on this laptop.
- **Message now** writes a short message for you to change, and opens it in WhatsApp. You press send.
- **In 10 min**, or any time you say, brings it back. After a call, Kitefall checks whether you got through.

Without an answer it asks twice more over about 12 minutes, waits another 20, then leaves it on your list. "10 minute baad" comes exactly on time, not early.
After asking, the microphone listens for one answer, 15 seconds at most, unless Kitefall is muted. Kitefall has to be running: a one-time reminder that was
missed comes up the next time you start it, but a missed daily one waits for its next time.

### Add the side panel to your own Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick the `extension` folder here.
3. Press `Alt+B` to open the panel, or `Alt+Shift+B` to open it and start talking. Press `Alt+Shift+B` again to send.

Turn on **Work on this page** to let Kitefall use the page in front of you, with your own login. Keep the panel open while it
works. If a shortcut does nothing, set it at `chrome://extensions/shortcuts`.

### Talk to it on WhatsApp

1. Make a [Twilio](https://console.twilio.com) account, open the WhatsApp sandbox, and send its `join …` message from your phone.
2. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `KITEFALL_PHONE` (your number, such as `+91…`) to `.env`, then restart Kitefall.
3. Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) if you
   want pictures and voice replies. Without it you get text only.

Send work as text or a voice note. Kitefall sends back results and pictures, and asks before anything final: reply *haan* or
*nahi*. Send *status* to see how it is going, or *cancel* to stop. Don't send *stop*, which leaves Twilio's sandbox. You
have to join the sandbox again every three days.

### Files and settings

Install ffmpeg to record for longer than 30 seconds. The speaker button on the board mutes the voice.

Files go in `~/Kitefall`. To use another folder, set `KITEFALL_FOLDER`. Run `npm test` for the tests.

## How it uses Sarvam

- **Saaras** turns voice notes, lectures and other recordings into text.
- **Sarvam 105B** splits a message into jobs, and puts the results into words.
- **Bulbul** says them out loud, on the laptop or as a WhatsApp voice reply.
- **Token Factory** (`deepseekv4.1-flash-1214`) does each job, one tool call at a time.

## Open source it is built on

[Playwright](https://playwright.dev) drives Chrome, [Readability](https://github.com/mozilla/readability) finds the article on a page,
[MarkItDown](https://github.com/microsoft/markitdown) reads documents, [python-pptx](https://github.com/scanny/python-pptx),
[python-docx](https://github.com/python-openxml/python-docx) and [Matplotlib](https://matplotlib.org) make them, LibreOffice and Poppler show them,
[yt-dlp](https://github.com/yt-dlp/yt-dlp) fetches lectures, [Croner](https://github.com/Hexagon/croner) keeps time, the
[MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) connects plugins and [Bubblewrap](https://github.com/containers/bubblewrap) is the sandbox.

## What keeps it safe

- **Your yes is enforced in code.** Final buttons, promises such as "I agree" and form submissions wait for you, and a
  page can't send a form behind an innocent-looking button.
- **Passwords, card details and ID numbers** are never typed by the agent. You fill them in yourself.
- **Commands run in a sandbox** that sees only the work folder. It has no internet, no home folder and no keys.
- **Chrome uses its own profile**, separate from your everyday one, and can't open pages on your laptop or home network.
- **Your own tabs are off limits** until you hand over that page, and Chrome asks you once for each website. It
  can't leave that website or use any other tab.
- **Your history stays here.** Tasks, their steps and the last picture of each window are kept in `~/.kitefall/history`, readable
  only by you. Delete any of them from the Tasks page.
- **WhatsApp works for one number only.** Your laptop asks Twilio for new messages, so nobody can send it any directly. Only a
  plain yes to the question it just asked counts as a yes.
- **Pictures for WhatsApp** get a link nobody can guess, which stops working after five minutes. They pass through Cloudflare, and Twilio keeps a copy.
- **The control page** only answers this laptop, and only its own page and this extension can give orders.

Known limits: a page that sends data with a script instead of a form is only caught by its button's wording, and the check
for commands that delete files covers the common ones. What the agent reads is sent to Sarvam to decide the next step.
