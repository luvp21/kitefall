# Kitefall

**You put it off. Kitefall gets it done.** Send it your everyday tasks like a note to yourself. They get done on your own laptop, and it asks before
anything final.

![Four messages from a phone hang on a line. The laptop opens, they turn into jobs, and fall one by one as they are done.](docs/kitefall.webp)

*A real run, sped up. Four messages were sent while Kitefall was off. 52 seconds after it came on, 2 were done and 2 were down to a small
step. The bill, the marks and both websites were made up for the test.*

Think of something on the way home and you'd text it to yourself, where it stays. Send it to Kitefall on WhatsApp or Telegram instead. Two words are enough:
"bijli bill". It waits while the laptop is closed, and starts when you open it.

| You say | It does |
|---|---|
| "Enter these marks on the college site" | Types the first row and asks you. Then it does the rest, and says which rows the site refused, and why |
| "Fill in the internship form", with your photo, signature and CV | Fills it with your saved details, attaches your files in the size the site asks for, and waits for your yes |
| "Papa's electricity bill, how much and by when?" | Reads the scan, checks the sums, and reminds you before the last date |
| "Email my HOD, I need leave on Monday" | Writes it with their name, your course and your roll number in it, because you told it once |
| "I've put off the dentist for two months" | Writes down what to say, and leaves you one small step |

Up to four jobs run side by side. Talk or type, in English, Hindi, Hinglish or nine more Indian languages.

**It knows you.** Tell it about yourself for a minute, or just use it: it remembers who you are, who your people are and how you write. What it
doesn't know yet, such as your HOD's name, it asks once and keeps. No email comes back with [Your name] in it, and you can see and remove everything
it knows.

## Try it

You need Ubuntu or macOS, and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/luvp21/bada-bhai kitefall && kitefall/install.sh
```

It lists what it will install and asks first. Then type `kitefall`, and the board opens at http://127.0.0.1:4747. To write to it from your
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
| Four messages sent while it was off, four times | Over after about 80, 70, 85 and 52 seconds. 2 done and 2 down to a small step, each time ([details](docs/while-the-laptop-is-off.md#how-long-it-takes)) |
| Four letters, after telling it once about a made-up student | No question and no blank in any of them, two runs out of two. Without the memory, all four had blanks |
| 24 rows typed into a practice site | 22 were in after 48 seconds. The other 2 had mistakes, and came back with the reason |
| A syllabus from a college website, made into slides | There after 97 seconds, and checked by a second agent after 136 |

On real websites, in the user's own signed-in Chrome, on 27 December 2026:

| Job | Result |
|---|---|
| A photo of a shopping list, into an Amazon cart | All six things were in after 157 seconds. It asked which phone the charger was for. Nothing was bought |
| A company's internship form | Filled in for a made-up person, and left at the submit button |
| A city's own website: is this bill paid, and where is the receipt? | It read the number off the photo, found the bill and brought back the receipt |
| Trains between two cities | The website asked a small sum. The user typed the answer at the circle, and the list came by itself |

Real websites can still stop it, above all with a CAPTCHA. A whole train booking, up to the payment, has only worked on a practice site so far,
and the Mac version has had far less testing. Check its answers before you rely on them.

## What it won't do

- **It asks first** before it submits, sends, buys or deletes. The rule is in the code, so a website can't talk it out of it.
- **It never types** passwords, card details, one-time codes or ID numbers, and it never pays or solves a CAPTCHA. It calls you, and
  [circles the place on the page](agent/README.md#when-it-needs-you-it-circles-the-place).

What a job reads goes to Sarvam. Messages from your phone pass through Telegram and our server, or through WhatsApp and Twilio; which
[says what it can see](server/README.md#what-it-can-see). The rest stays on your laptop.

## Read more

- **[`agent/`](agent/README.md)** does the work on your laptop. [How its helpers and checkers work](docs/crew.md)
- **[`live/`](live/README.md)** runs the "Try it" page, with a Kitefall of their own for everyone who visits.
- **[`server/`](server/README.md)** keeps your messages [while the laptop is off](docs/while-the-laptop-is-off.md).
- **`studio/`** is the board and the Chrome side panel, and **`site/`** the website (`cd site && npm install && npm run dev`).
- **[Why kites, and not points](docs/why-kites.md)**, with the research behind it.
- **`web/`** and **`android/`** hold Bada Bhai, an earlier shopping advisor from the same project.
