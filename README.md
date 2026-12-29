# Kitefall

Live at **[kitefall.luvvv.me](https://kitefall.luvvv.me)**

**You put it off. Kitefall gets it done.** Send it your everyday tasks like a note to yourself. They get done on your own laptop, and it asks before
anything final.

[![The demo film, 6:49. A to-do list hangs on a string next to its owner: check papa's tax bill, book the train, fill the college form.](docs/demo.webp)](https://youtu.be/gnRAV43JYbc)

*The [demo film](https://youtu.be/gnRAV43JYbc): the problem, the jobs it does on real websites, and how it works.*

Think of something on the way home and you'd text it to yourself, where it stays. Send it to Kitefall on WhatsApp or Telegram instead. Two words are enough:
"bijli bill". It waits while the laptop is closed, and starts when you open it.

![The live version. Kitefall found the best night train from Delhi to Lucknow, with its fare and free seats, and left the booking as the one step for the person.](docs/try.webp)

*A real run on the [live version](live/README.md): two minutes on the real railway timetable, and the booking is left for you.*

| You say | It does |
|---|---|
| "Is this bill paid? Send me the receipt", with a photo of it | Reads the number off the photo, looks it up on the city's own website, and sends the receipt back to your chat |
| "Book the night train on Friday" | Finds it, fills in the travellers and stops at the payment page. The sign-in, the CAPTCHA and the payment are yours |
| "Sugar is finished", "we need tea", and on Sunday "order my list" | Keeps the list all week, asks once if two days is okay, and fills the cart. You look it over and pay |
| "Enter these marks on the college site" | Types the first row and asks you. Then it does the rest, and says which rows the site refused, and why |
| "Fill in the internship form", with your photo, signature and CV | Fills it with your saved details, attaches your files in the size the site asks for, and waits for your yes |
| "Email my HOD, I need leave on Monday" | Writes it with their name, your course and your roll number in it, because you told it once |
| "I've put off the dentist for two months" | Writes down what to say, and leaves you one small step |

With a [Kitefall server](server/README.md), lists and reminders don't wait for the laptop at all: the Telegram bot keeps the list and reminds you while
it is closed.

Up to four jobs run side by side. Talk or type, in English, Hindi, Hinglish or nine more Indian languages.

**It knows you.** Tell it about yourself for a minute, or just use it: it remembers who you are, who your people are and how you write. What it
doesn't know yet, such as your HOD's name, it asks once and keeps. No email comes back with [Your name] in it, and you can see and remove everything
it knows.

## Try it

You need Ubuntu or macOS, and a [Sarvam API key](https://indus.sarvam.ai/key-management). Ubuntu needs git first (`sudo apt install git`), and a Mac
needs [Homebrew](https://brew.sh).

```bash
git clone https://github.com/luvp21/kitefall && kitefall/install.sh
```

It lists what it will install and asks first. Then type `kitefall`, and the board opens at http://127.0.0.1:4747.
`kitefall update` gets the newest version. To write to it from your
phone, [connect Telegram, WhatsApp or both](agent/README.md#talk-to-it-from-your-phone).

## What Sarvam does in it

Every model in it runs through Sarvam: Sarvam's own, and DeepSeek V4.1 for the work in Chrome and with files. Without a key, nothing happens.

| Job | Model |
|---|---|
| Splitting what you said into jobs, using Chrome and files, checking the result | `deepseekv4.1-flash-1214`, and `deepseekv4.1-flash-1017` when it can't be reached |
| Short answers while you talk | `sarvam-105b-conversations` |
| Telling a yes from a no in your own words, a harmless button from a final one, a whole answer from one with a gap, and a long job that needs more time from one that is stuck | `sarvam-prism` |
| Hearing you, and speaking | `saaras:v4` and `bulbul:v4-flash` |
| Reading scans, bills and handwriting | Document AI |

## How well it works

Our own tests from 26 December 2026, on one Ubuntu laptop.

| Test | Result |
|---|---|
| Four letters, after telling it once about a made-up student | No question and no blank in any of them, two runs out of two. Without the memory, all four had blanks |
| A syllabus from a college website, made into slides | There after 97 seconds, and checked by a second agent after 136 |

On real websites, in the user's own signed-in Chrome, on 27 December 2026:

| Job | Result |
|---|---|
| A photo of a shopping list, into an Amazon cart | All six things were in after 2:37. It asked which phone the charger was for. Nothing was bought |
| A company's internship form | Filled in for a made-up person, and left at the submit button |
| A city's own website: is this bill paid, and where is the receipt? | It read the number off the photo, found the bill and brought back the receipt |
| Trains between two cities | The website asked a small sum. The user typed the answer at the circle, and the list came by itself |

Real websites can still stop it, above all with a CAPTCHA. A whole train booking has reached the payment page, but not every time,
and the Mac version has had far less testing. The question whether two days is okay is newer than the cart above, and has only run in our own
tests so far. Check its answers before you rely on them.

## What it won't do

- **It asks first** before it submits, sends, buys or deletes. The rule is in the code, so a website can't talk it out of it.
- **It never types** passwords, card details, one-time codes or ID numbers, and it never pays or solves a CAPTCHA. It calls you, and
  [circles the place on the page](agent/README.md#when-it-needs-you-it-circles-the-place).

What a job reads goes to Sarvam. Messages from your phone pass through Telegram and our server, or through WhatsApp and Twilio.
[What our server can see](server/README.md#what-it-can-see) is written down. Your lists and reminders are kept there too, encrypted. The rest stays on your laptop.

## Read more

- **[`agent/`](agent/README.md)** does the work on your laptop. [How its helpers and checkers work](docs/crew.md)
- **[`live/`](live/README.md)** runs the live version on our website, with a Kitefall of their own for each visitor. It is open by invitation.
- **[`server/`](server/README.md)** keeps your messages [while the laptop is off](docs/while-the-laptop-is-off.md).
- **`studio/`** is the board and the Chrome side panel, and **`site/`** the website (`cd site && npm install && npm run dev`).
- **[Why kites, and not points](docs/why-kites.md)**, with the research behind it.
- **[`web/`](web/README.md)** and **[`android/`](android/README.md)** are not part of Kitefall. They hold Bada Bhai, a shopping advisor we built before it.
