# Kitefall agent

Hand over your pending work in one message or voice note. Kitefall splits it into jobs and does up to four at once on
your laptop, in Chrome and in a work folder. It asks before anything is submitted, sent, bought or deleted.

It is an early version for Ubuntu and macOS.

## Set up

```bash
git clone https://github.com/luvp21/kitefall && kitefall/install.sh
```

The installer works on Ubuntu and on a Mac with [Homebrew](https://brew.sh). Ubuntu needs git first: `sudo apt install git`.
It shows what is missing and asks once. Then it installs
that, allows the sandbox, builds the app and asks for your Sarvam key, which stays hidden and goes into `.env`. Google Chrome and Node.js 24
come from their own makers. That Node is checked and kept in `~/.kitefall/node`, away from any other you use.

| Type | What happens |
|---|---|
| `kitefall` | Starts it and opens the board. `Ctrl` `C` stops it |
| `kitefall update` | Gets the newest version and sets it up |
| `kitefall key` | Changes the Sarvam key. It is checked first, and a running Kitefall uses it within a few seconds |
| `kitefall login on` | Starts it by itself when you log in. `kitefall login off` ends that |
| `kitefall/install.sh` | Safe to run again. It only installs what is missing |
| `kitefall/install.sh --no-documents` | Leaves out the document and video tools, about 400 MB plus LibreOffice |

If the terminal doesn't know `kitefall` yet, open a new one, or type `kitefall/kitefall` where you installed it. To remove it all, type
`kitefall login off`, then delete the `kitefall` folder, `~/.kitefall` and `~/.local/bin/kitefall`. Your files in `~/Kitefall` are yours to keep.

### Set up by hand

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
LibreOffice, Poppler and ffmpeg. About 400 MB goes into `~/.kitefall/toolbox`.

```bash
sudo apt install libreoffice poppler-utils ffmpeg python3-venv     # Ubuntu
npm run tools
```

```bash
brew install uv poppler ffmpeg                        # Mac, with Homebrew
brew install --cask libreoffice
npm run tools
```

### What is different on a Mac

- Commands run in macOS's own sandbox. It gives them the work folder, folders you opened and system programs, but no internet, keychain,
  clipboard or other apps. Unlike on Ubuntu, a command can't start a small web server and talk to it, and there is no memory limit.
- Word files are shown on the board as usual, but Kitefall can't turn them into PDFs for you.
- macOS asks once whether your terminal may use the microphone. Kitefall needs that, and ffmpeg, to hear you when it asks what is in the way.
- `Alt` is the `Option` key.
- Chrome windows are placed for a 1440 × 860 screen. For another size, add `KITEFALL_SCREEN=1728x1080` to `.env`.

### Hand it a photo, a scan or a file

Attach it with the paper clip, paste it, or drop it on the message box, on the board or in the side panel. From your phone, send a photo
or a PDF. Say what should happen with it, or send it without a word: a photo of a bill comes back with the amount, the last date and
one step left for you.

Ask "is this pending or paid?" and Kitefall doesn't trust the paper. It opens the website printed on the bill, looks up your number there
and tells you what is due today. If the page has a CAPTCHA, that part is yours. Then say "download the receipt": it goes on in the same tab, and
the file comes to your chat. Searching, downloading, printing, choosing from a list and going to the next page need no yes.

- From your phone, a photo without a word starts nothing. Kitefall asks what to do with it, asks again after 2 minutes, 10 minutes and an hour, and
  waits for your words or voice note, also over a restart. Other work you send in the meantime goes on by itself.
- A paper photographed on its side is turned upright before it is read.
- Sarvam's Document AI reads print and handwriting in 22 Indian languages and English. A PDF that already has text is read on your
  laptop, and only its scanned pages are sent.
- It guesses words it can't make out. Kitefall checks that amounts add up, but look at the paper before you pay or sign.
- Up to 5 files of 25 MB each, and the first 60 pages of a PDF. They are kept in the `Attached` folder inside your work folder.
- Reading costs ₹0.50 a page from your Sarvam credits.

This needs the sandbox and the document tools from above.

### Let it attach your files

Many forms want a photo of 20 KB to 50 KB in exactly 200 x 230 pixels, a signature, and a CV below 500 KB. Send the files as they are, from
your phone or the board, and say which form they are for. Kitefall reads the limits next to each upload box and attaches a copy that keeps to them.

- A photo is cut to the shape with the head kept. A photographed signature becomes ink on white, without the empty sheet around it. A scan gets
  lighter, and a Word file or a picture becomes a PDF if the site takes nothing else. Your own files are never changed; the copies are in `Fitted`.
- What you sent or named goes in without a question. Any other file, and every ID paper, waits for your yes, with the file shown to you.
- It remembers which file is your photo, signature or CV, so the next form needs none of them again.
- It can't use pages that only take files dragged from a folder, and it can't read HEIC pictures.

### Give it the paper form you've been avoiding

Take a photo of the form, even a crooked one on a table, and say "fill this in". Kitefall lays the page flat, finds every empty line,
box and tick box, and writes your answers on a clean copy as a PDF. The photo itself is never changed.

- It uses what it knows about you and asks once for whatever is missing, which it then remembers. It answers in the form's language.
- ID, card and account numbers, signatures and promises such as "I declare" stay empty. Those are yours, by hand.
- PDFs with real fields are filled through those fields. A form that was typed on a computer never leaves your laptop to be read, but its text
  goes to Sarvam to work out the answers.
- Up to 10 pages. Look it over before you sign: a line it doesn't recognise stays empty.

### When it needs you, it circles the place

Passwords, one-time codes, card details, CAPTCHAs and the Pay button are always yours. When a job gets to one, Kitefall calls you, and a pen
circle shows where on the page. Fill in a field and the circle moves to the next one, then to the button, and on to the next page. Press
**I’ve done it** next to it, or on the board or your phone, and the job goes on. After a CAPTCHA or a sign-in it goes
on by itself. A form with a password is never sent for you.

It sees that a private field is filled in, never what is in it. Some payment companies put their fields in a box of their own that it can't look
into. Then the whole box is circled.

When it only needs to know something, such as a passenger's age, the question comes up on the page with a field for your answer, on a
thread from the place it is about. Type it there and press Enter, or type it into the page's own field. If there are a few things to
pick from, each one is a button, with the best one first. A yes or no comes up right next to the button it is about. The question is on the
board and in the chat too, and the first answer counts. If you are busy with something else, the page stays behind until you go there. Passwords,
card details and ID numbers are never asked for this way: those go straight into the website, by you.

### Book a ticket, up to the payment

*Book the night train from Delhi to Lucknow on Friday, for me and Papa.* Kitefall searches, picks a train with seats in the class you want, and fills in the
travellers from what it knows about you. An age it doesn't know, it asks for right at that field.

- You sign in, type the CAPTCHA and pay. It circles each of them when it gets there.
- If everything is full, it asks before it tries anything else, with the two or three best options as buttons.
- It takes no insurance, meals or other extras unless you asked for them. No seat is held until you have paid.
- It has reached the payment page of the railway's website, but not every time. Buses, flights and events work the same way and are less tested.

### Fill a list all week, order it once

Tell it when something runs out, on the board or from your phone: "add sugar to my list", "tea is finished", "shampoo khatam ho gaya". "What's on my list?"
shows it, and "take tea off" takes it off. When you are ready, say "order my list from Amazon".

- It asks one thing first: do you need it now, or is two days okay? Two days gets you the cheapest that comes in time, all in one cart. Now gets you
  what comes first. Say "by tomorrow" and it doesn't ask.
- If something can't be chosen without knowing more, such as which phone a charger is for, it does the rest and asks at the end.
- It fills the cart, compares it with your list and explains every charge. It never presses Buy. You look it over and pay.
- Things leave the list once that job worked. Any other list works too, such as "add a charger to my packing list".

With a [Kitefall server](../server/README.md), the list is there in Telegram while the laptop is closed. Ordering waits until it opens.

### Show it once, and it types the whole list

For the job everybody puts off: a list on one side, a website that wants it one row at a time on the other.

**Just say it.** Attach the list, on the board or from your phone: *Enter these students at college.example/students/new, session 2026-27*.
Kitefall opens the page in its own Chrome, types the first row and asks before it saves it. Then it shows how it will do the others, and types
them after your second yes. If the site needs a login, you sign in once in that window.

**Or show it once.** For a page that is already open in your own Chrome, with your own login: in the
[side panel](#add-the-side-panel-to-your-own-chrome), turn on **Work on this page** and press **Type a whole list here**.

1. Add the list: Excel, OpenDocument, CSV, a table in Word, a PDF, or a photo of a list on paper.
2. Type any one row yourself, until it's saved. Kitefall watches the page and notes what you do.
3. It shows you what it understood: which column goes where, what it changes on the way ("as a date", "only the first word",
   "F is Female"), what stays the same for every row, and which rows it can't do. Nothing is typed before you say yes.
4. It types the others. The first two are slow enough to follow, and the rest go as fast as the website lets them.

A row only counts once the website answers the way it did for yours. If the site refuses one, Kitefall leaves it for you with the site's
own words, and carries on. It asks you if the very first row fails, or three in a row. At the end there is a copy of your list
that says what became of every row.

It works with pages that reload and pages that don't, pop-ups, linked dropdowns such as state and city, and search boxes with a
list below. It can't pick dates in a calendar that only has buttons, type passwords or ID numbers, or repeat a payment. Up to 500 rows at a time.

### Clean up a folder

Say *clean up my Downloads*. Kitefall looks at the names, sizes and dates of the loose files and shows you the folders it would sort them into.
After your yes it moves them.

- It works in Downloads, Desktop, Documents and Pictures, and files stay inside the folder you name.
- It never renames, replaces or deletes a file. It doesn't look inside them either, except to find exact copies, which happens on this laptop. Those
  go into a folder called Copies.
- Folders, hidden files and unfinished downloads stay as they are.
- *Put my Downloads back* undoes the last time.

### Get your files, and let it into a folder

- It reads PDFs and Office files on the web, such as a syllabus or a set of rules, and can keep one for you: “download that paper and put it on my
  Desktop”. Files from websites land in the `Downloaded` folder inside your work folder, up to 25 MB each. Programs are never fetched.
- Slides come out as a real PowerPoint file whose text, tables and charts you can change. Every text is measured before it is placed, so nothing
  overlaps, and what the speaker says is in the notes.
- Every finished file has a **Download** button on the board, in the job itself and in the side panel.
- “Put it on my Desktop” or “save it in Downloads” puts a copy there. A file that is there already is never replaced.
- When a job needs another folder, such as “add a total to marks.csv in Documents, College”, it asks first: “Read and change files in
  Documents/College”. Your yes counts for that job only.

### Last dates come back by themselves

When a job ends with something only you can do and there is a last date for it, such as a bill or a form, Kitefall reminds you at 10 am the
day before, and once more on the last day. Tick the step and the reminders stop. You can also remove one from the list of things for later.

### Teach it something new

- **Skills:** put a folder with a `SKILL.md` in `~/.kitefall/skills`. It is the open [Agent Skills](https://agentskills.io) format, so
  skills made for other agents can work here too. `agent/skills` has the twelve built-in ones: bills, calls and visits, data reports, decisions,
  forms, learning, letters, shopping, slides, study notes, tickets and trips. A line `when:` in its header, with a pattern, hands it to every job that matches without waiting to be asked for.
- **Plugins:** Kitefall can use [MCP](https://modelcontextprotocol.io) servers. List them in `~/.kitefall/plugins.json`, in the format other apps
  use, then restart:

  ```json
  { "mcpServers": { "name": { "command": "npx", "args": ["-y", "some-mcp-server"] }, "other": { "url": "https://example.com/mcp" } } }
  ```

  Plugins run outside the sandbox with whatever access you give them, so add only ones you trust. Kitefall asks before it uses
  any plugin tool that isn't marked as only reading.

### What only you can do

Kitefall can't call your dentist or sign a letter. It gets the number, timings, papers and words ready, and leaves you one small step.
The job says what is really true, such as "Written, not sent yet" or "Ready, not paid yet", until you tick it, and never counts as done before that. Open steps come up once a day, at 7 pm
unless you change it on the You page. On your phone, answer *1 done*.

### It knows you

A letter that says "Dear [HOD's name]" is still work for you. Tell Kitefall about yourself once, on the **You** page, as text or by voice, or to the bot
under `/you`: "I'm in third year at Riverside College, my HOD is Dr. Mehta, Mr Shah is my landlord." From then on "email my HOD, I need leave on
Monday" is enough.

- **It picks things up by itself.** Facts in the tasks you send, and your answers to its questions, are remembered. It tells you what it noted, and
  next to each fact the You page shows the words it came from. What holds only for one job, such as a date, is not kept.
- **It asks once for what it doesn't know.** The first time you write to your landlord, it asks for their name and your flat, both in one question,
  instead of writing "Dear Sir/Madam". The answer is kept for every later job. If two jobs wait for the same thing, one answer is enough for both.
- **It doesn't ask twice.** Before a question reaches you, Kitefall looks whether you answered it before. "I'd rather not say" is an answer too: the
  work is done without it, and the You page shows it as asked, in case you want to fill it in later.
- **It leaves no blanks.** A letter with a placeholder such as [Your name] is sent back to be finished before you see it.
- **It can write like you.** Paste an email you wrote, and what it writes in your name greets, talks and signs off like that.
- **It works with websites too.** Save an address under a name, such as "College marks site", and you can just say that name.

It learns only from your own words, never from a website or a file. Everything is kept in `~/.kitefall/details.json`, readable only by you. Names, places
and habits go to Sarvam with each job. Your phone, email, address and long numbers go there only when a job needs them, and are never put into a web address or a
search. Passwords, cards and ID numbers are refused, and health, religion and money troubles are left out unless you ask it to keep them. You can change or remove
anything, or switch the remembering off.

### Your language

Everything is in English until you use something else. Say or write a job in Hindi or Hinglish and that job, its questions, its result and its voice
are in Hinglish. The same goes for Tamil, Telugu, Kannada, Malayalam, Bengali, Gujarati, Punjabi, Odia and Marathi, in which the voice is best and a few
of the fixed lines stay in English.

### How a job gets done

- **One agent leads.** It makes a plan you can see, with the points that must be true at the end, and it alone writes files and presses buttons.
- **Helpers look things up side by side.** For four products it sends four helpers. Each comes back with facts and the page each fact is from. A fact from a
  page the helper never opened is marked as not confirmed.
- **Another agent checks.** Files and planned jobs are opened by a second agent that didn't do them and can't change them. It compares them with your
  own words and sends mistakes back, twice at most. If something is still not right, you are told. Small jobs skip this.
- **A quick model spares you the waiting.** Sarvam's Prism answers a small question in a fraction of a second. It tells whether your message belongs to a
  photo that waits, whether an unclear button such as "Proceed" only shows something, and whether a looked-up answer covers all you asked, once every
  figure in it was found in what was read. It can only save a question or a slow check. Paying, sending and submitting always wait for your own yes.
- **Jobs hand over to each other.** "Compare laptops, add up my expenses, then write which one I can afford" runs the first two together, and the third
  gets both results. Later the same day, "now turn that into slides" still knows what "that" is.
- **A question doesn't wait unseen.** If you haven't answered on the board or your phone after a minute, it comes up over whatever you are doing. A
  short one can be answered right there. While you work on something together, it waits until you are done.
- **You can change your mind.** Say "keep it under 50,000" while it works, on the board or from your phone, and the job hears it before its next move.
- **It learns how you like things.** Say "from now on sign my notes with my first name" and it does. If you only correct one job, it asks at the end whether
  it should always do that. It learns this from your words alone, never from a website or a file.
- **It learns how a job is done.** When a job with your own files passes its check, the steps, the traps and the script are kept as a skill in
  `~/.kitefall/skills`. Next month's bank file starts from there. Both lists are on the You page, where you can remove anything.
- **It survives a restart.** Work that was cut off carries on by itself, unless it had already pressed or typed something on a website.

[Why it is built this way](../docs/crew.md), with the research behind it.

### Learn something

*I want to learn AI from Andrej Karpathy. Open his 5 beginner videos in the right order, and make notes from the first one.*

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
  questions, and every yes, are saved for the break, on the board and on your phone.
- **The break is when you decide.** After the time is up, or as soon as both sides are finished, you get five minutes to say yes or no.
- **At the end** you see how many jobs came off your pile and how long they had been put off. What you didn't finish stays on your list.

It never says yes for you, however long you are busy. A session ends if Kitefall is restarted, but its jobs stay in your history.

### Get me started

Starting is the hard part. Press **Get me started** on a step that is left for you, or say what you can't begin: *I can't start on
my résumé*. Kitefall cuts it into two to four tiny moves, the first about a minute long, and stays with you by voice. Your kite climbs with each one.

Stuck? Press **I'm stuck** and say why, or tap a reason:

- Too big, unclear, awkward or boring: the move is replaced by a smaller one, with the exact words if you need them.
- "You do it": Kitefall takes the job, and still asks before anything final.
- Not now: it goes quiet and brings the move back later.

If the laptop is quiet for longer than the move should take, it asks once what is in the way, then waits for you. It never scolds, counts slips or looks at
which websites you open.

The microphone is on only while the board asks "What's in the way?" or a reminder asks its question, for 15 seconds at most. A silent room is never sent anywhere, and muting Kitefall keeps
the microphone off. Your answer goes to Sarvam. On Ubuntu, noticing a quiet laptop needs GNOME, its usual desktop.

### Let go

Everything you put off is a kite hanging over you, and the longer you have put it off, the bigger it gets. Finish it and it's cut loose. The
kite falls, Kitefall tells you how long it hung and how little it took, and it's yours to keep on the **Let go** page.

- Orange kites are the ones you cut yourself, and plain paper ones are Kitefall's. The first one after three or more quiet days is gold.
- **Save as a picture** makes one image of everything you let go of, with only numbers that are known. It is made on your laptop and lands in your downloads. Nothing is posted.
- Pick how many you want to cut this week, and your own treat for it. It's optional.
- No points, ranks or streaks, and nothing is ever taken away. Jobs that run by themselves on a schedule don't count.
- While you work on it together, Kitefall's kites wait for the break. Mute Kitefall and nothing is said out loud.

[Why it works this way](../docs/why-kites.md), with the studies behind it.

### Do it later, or every day

Say when: "tonight at 11", "tomorrow at 9 am" or "every day at 8 pm". Jobs for later are listed on the Tasks page and start by themselves while
Kitefall is running. A job that was missed starts the next time you open it: one-time jobs always, repeating ones once and up to 12 hours late.

### Reminders that help you do it

Say anything you have to do yourself: "call Mum at 8", "take my medicine every night at 9" or "turn off the
gas in 10 minutes".
At 7:58, two minutes early, Kitefall asks out loud, in a pop-up, on the board and on your phone if it is connected: call now, or message?

- **Call now** shows a code. Scan it with your phone and the number is ready to dial. Kitefall asks for a number once and keeps it on this laptop.
- **Message now** writes a short message for you to change, and opens it in WhatsApp. You press send.
- **In 10 min**, or any time you say, brings it back. After a call, Kitefall checks whether you got through.

Without an answer it asks twice more over about 12 minutes, waits another 20, then leaves it on your list. "In 10 minutes" comes exactly on time, not early.
After asking, the microphone listens for one answer, 15 seconds at most, unless Kitefall is muted.

With a [Kitefall server](../server/README.md), a reminder also comes in Telegram when the laptop is closed, with a button to tick it off. Without one, Kitefall
has to be running: a one-time reminder that was missed comes up the next time you open the laptop, and a daily one does if it is still the same day.

### Reminders for the right moment

Some things have no time. Say what they should wait for:

- "**When I next open YouTube**, remind me about my assignment." This needs the Chrome extension, and works for any website.
- "**When I'm back at my laptop**, find the cheapest train to Goa." After ten minutes away, or when the laptop wakes up.

Kitefall works out the first small steps right away. When the moment comes it asks, and **Start now** goes straight to the first step.
"Every time I open Instagram" asks at most once an hour. Tabs that Kitefall opens for a job don't count. It can't notice games or other
programs yet, and says so.

### Add the side panel to your own Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick the `extension` folder here.
3. Press `Alt+B` to open the panel, or `Alt+Shift+B` to open it and start talking. Press `Alt+Shift+B` again to send.

Turn on **Work on this page** to let Kitefall use the page in front of you, with your own login. Keep the panel open while it
works. If a shortcut does nothing, set it at `chrome://extensions/shortcuts`.

### Talk to it from your phone

If you were given the address of a [Kitefall server](../server/README.md), put it in `.env` as `KITEFALL_SERVER=https://…` and restart. Kitefall prints a link,
and once you open it on your phone, that chat is yours. The bot then answers while the laptop is closed, too.

Or make a free Telegram bot of your own, set up in about two minutes:

1. In Telegram, open [@BotFather](https://t.me/BotFather) and send `/newbot`. Give it a name, then a username that ends in `bot`.
2. Copy the token it gives you after `TELEGRAM_BOT_TOKEN=` in `.env`, then restart Kitefall. The token is a password: never share it.
3. Kitefall prints a link. Open it and press **Start**. From then on the bot is yours, and it ignores everybody else.

Send work as text, a voice note, a photo or a file. Results come back with a picture and the files that were made, and a voice note is
answered with one. One message follows each order and changes as the work goes on. Before anything final you get a fresh picture of the
window and two buttons: **Yes, go ahead** or **No**. What you send while
Kitefall is off waits, and starts when it is back ([how that works](../docs/while-the-laptop-is-off.md)).

Everything the board does is in the bot's menu:

| Send | What you get |
|---|---|
| `/jobs` | Every job, old and new. Open one to watch its window live, tell it something, stop it, carry on, do it again, get its files or delete it |
| `/left` | Only what needs you: questions, and the steps that are yours |
| `/later` | Reminders and repeating jobs, and a way to take them off |
| `/together 25 my report and the bills` | Work side by side. Your phone stays quiet until the break |
| `/stuck my essay` | Tiny first moves, one at a time, with "I'm stuck" under each |
| `/sky` | What you let go of, and your goal for the week |
| `/you` | What Kitefall knows about you, a place to tell it more, and what it learned |
| `/settings` | Voice, the daily reminder, the weekly goal and your treat |

Two things still need the laptop: signing in or typing a password in its Chrome, and handing over a tab you have open.

Files you send can be up to 20 MB, and files that come back up to 50 MB. To move the bot to another Telegram account, delete
`~/.kitefall/telegram.json` and restart.

#### WhatsApp

It runs next to Telegram, through Twilio's WhatsApp sandbox. Each chat tells you about the jobs you sent there.

1. In the Twilio console, open **Messaging**, **Try it out**, **Send a WhatsApp message**. Read the terms, and turn the sandbox on.
2. From your phone, send the `join …` words it shows to the sandbox number.
3. Under **Sandbox settings**, put `https://twimlets.com/echo?Twiml=%3CResponse%3E%3C%2FResponse%3E` into **When a message comes in**. It is an address of
   Twilio's that answers with nothing. With an empty box, Twilio still sends an answer of its own now and then.
4. Put the account's SID and token in `.env` as `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`, and your number with its country code as `KITEFALL_PHONE`.
5. Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), which pictures and PDFs need, and start Kitefall.

Photos, voice notes, PDFs and results work as on Telegram. There are no buttons and no menu there, so you answer in words. A long result comes as its
main point, and `more` brings the details. What you send while the laptop is off waits at Twilio. A sandbox is for trying it out: you join again every
three days, Kitefall can only write within a day of your last message, and the word `stop` on its own leaves the sandbox, so send `cancel` to stop a
job. For more than that you need a WhatsApp sender of your own, and Meta's terms for businesses apply.

### Files and settings

Install ffmpeg to record for longer than 30 seconds. The speaker button on the board mutes the voice.

Files go in `~/Kitefall`. To use another folder, set `KITEFALL_FOLDER`. Run `npm test` for the tests.

## How it uses Sarvam

- **Saaras** turns voice notes, lectures and other recordings into text.
- **Sarvam 105B** puts results into words, understands your answers to reminders, and cuts a job into tiny moves.
- **Document AI** reads photos, scans and handwriting.
- **Bulbul** speaks: results, questions and reminders, on the laptop or as a voice reply on your phone, with its own voice for each language.
- **Prism** settles small questions at once: a yes in your own words, words that belong to a photo, a button that only shows something.
- **Token Factory** (`deepseekv4.1-flash-1214`) splits a message into jobs, does them one tool call at a time, and runs the helpers and the checker.
  `deepseekv4.1-flash-1017` takes over if it says nothing for 12 seconds.

## Open source it is built on

[Playwright](https://playwright.dev) drives Chrome, [Readability](https://github.com/mozilla/readability) finds the article on a page,
[MarkItDown](https://github.com/microsoft/markitdown) reads documents, [python-pptx](https://github.com/scanny/python-pptx),
[python-docx](https://github.com/python-openxml/python-docx) and [Matplotlib](https://matplotlib.org) make them, LibreOffice and Poppler show them,
[yt-dlp](https://github.com/yt-dlp/yt-dlp) fetches lectures, [Croner](https://github.com/Hexagon/croner) keeps time, the
[MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) connects plugins and [Bubblewrap](https://github.com/containers/bubblewrap) is the sandbox.

## What keeps it safe

- **Your yes is enforced in code.** Final buttons, promises such as "I agree" and form submissions wait for you, and a
  page can't send a form behind an innocent-looking button.
- **Watching you type one row** only happens after you add a list, only on the site you handed over, and an orange frame shows it. What is in
  a private field is never read. A sheet stays on this laptop. Sarvam gets a photo of a list, and if a dropdown uses other words
  than your list, the options and the entries of the columns that could fit.
- **Passwords, card details and ID numbers** are never typed by the agent, on websites or on paper forms, and it can't ask you for them.
  You fill them in yourself. Signatures too.
- **The Telegram bot listens to one person.** Whoever sends the code shown on this laptop first is its owner, and nobody else gets an answer.
  Your laptop asks Telegram for news, so nothing on it can be reached from outside. A button only ever answers the question it is under.
- **Telegram can read bot chats.** They are not end to end encrypted, so results, pictures of the window, files and any saved detail you open there pass through its servers.
- **Commands run in a sandbox** that sees the work folder and the folders you opened for that job. It has no internet and no keys.
- **Your yes opens a folder** for one job, to read only or also to change files. Hidden files and keys in it stay covered up. The whole home
  folder, hidden folders such as `.ssh`, the folders where browsers keep sign-ins and Kitefall's own program never open.
- **Sorting a folder** works in Downloads, Desktop, Documents and Pictures. The file names go to Sarvam to decide what belongs together. If you
  didn't name the folder yourself, Kitefall asks before it even looks.
- **Chrome uses its own profile**, separate from your everyday one, and can't open pages on your laptop or home network.
- **Your own tabs are off limits** until you hand over that page, and Chrome asks you once for each website. It
  can't leave that website or use any other tab.
- **Your browsing stays in Chrome.** For "when I open YouTube", the extension compares addresses by itself. Kitefall only hears
  which of your plans came up, never which page you opened.
- **Photos and scanned pages go to Sarvam** to be read, without their file name and without the place a photo was taken. Sarvam
  [keeps documents for 45 days](https://docs.sarvam.ai/doc-ai/resources/data-retention) by default, and Kitefall has no way to delete them sooner.
  Don't hand over a page you wouldn't want kept there.
- **Your history stays here.** Tasks, their steps and the last picture of each window are kept in `~/.kitefall/history`, readable
  only by you. Delete any of them from the Tasks page.
- **WhatsApp**, if you use it, listens to your number only. Your laptop asks Twilio for news, so nothing on it can be reached from outside, except
  the picture or PDF it is sending. That gets a link nobody can guess, which stops working after five minutes. Messages and files also pass
  through Twilio and WhatsApp.
- **The control page** only answers this laptop, and only its own page and this extension can give orders.

Known limits: a page that sends data with a script instead of a form is only caught by its button's wording, and the check
for commands that delete files covers the common ones. What the agent reads is sent to Sarvam to decide the next step.
