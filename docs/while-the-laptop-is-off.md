# What you send while the laptop is off

You think of something on the way, and send it to the bot like a note to yourself. This is what happens to it.

## It waits

With a [Kitefall server](../server/README.md), the bot answers right away, even when the laptop is off. It shows a list of what is waiting, and ✕ takes something off that list. It keeps messages for 14 days. Without a server, Telegram itself keeps them for up to 24 hours, and the chat stays quiet until the laptop is on.

When Kitefall starts, or the laptop wakes up, it gets everything that is waiting and answers with one message that follows all the jobs. When all of them are over, one line says how it went.

- **Times count from when you wrote it.** "Tomorrow" means the day after you sent it, not the day after you opened the laptop.
- **A reminder whose time has passed** rings at once, says what time it was for, and asks what to do.
- **A last date that has passed** means it asks if you still want it before it does anything.
- **An old "yes" or "status"** is ignored. A yes only ever answers the question that is open.
- A message that was dealt with is written down, so a restart doesn't do it twice.

`kitefall login on` starts Kitefall by itself when you log in. `kitefall login off` ends that.

## It works where you are signed in

Turn on "Use my signed-in Chrome" in the side panel, and Chrome asks you once. Jobs then open as tabs in the Chrome window you already have, so websites know you. They are kept in one tab group called Kitefall, which you can fold away or close at once. A tab stays behind the others while you are using the laptop, or while the board is in front. While the switch is off, jobs run in a separate Chrome that belongs to Kitefall, where you aren't signed in.

- It only works in tabs it opened itself. Your other tabs are never read, and a picture is only taken while the job's own tab is in front. If nobody has touched the laptop for a minute, the tab comes forward for that moment.
- A job stays on the website it began on, or on the ones you named. Any other website needs your yes, once.
- After it has seen a page of yours, it opens no unknown link out of sight, as a link could carry something away.
- Anything final still waits for your yes. Passwords, cards and one-time codes are left to you.
- If your Chrome can't be reached, the job says so and uses Kitefall's own window.
- Pages that are only read are opened in a separate Chrome that shows no window. It doesn't know any of your accounts.
- After an update of Kitefall, Chrome may go on with the older extension. The board says so then, and opening the side panel once updates it.

## CAPTCHAs are yours

Kitefall never tries to solve one. It fills in everything else, then calls you with a pop-up on the laptop, and on the phone for jobs you sent from there. Once you have done it, the job goes on by itself.

## What we don't know

- It is tested on practice pages with a real Chrome and the real extension, and not yet on a real electricity or college website.
- Waking up was tested by freezing Kitefall while its connection was open, which is what closing the lid does. A real night's sleep, with the Wi-Fi coming back late, is not tested yet.
