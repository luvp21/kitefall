# What you send while the laptop is off

You think of something on the way, and send it to the bot like a note to yourself. This is what happens to it.

## It waits

With a [Kitefall server](../server/README.md), the bot answers right away, even when the laptop is off. It shows a list of what is waiting, and ✕ takes something off that list. It keeps messages for 14 days. Without a server, Telegram itself keeps them for up to 24 hours, and the chat stays quiet until the laptop is on.

When Kitefall starts, or the laptop wakes up, it gets everything that is waiting and answers with one message that follows all the jobs. When all of them are over, one line says how it went.

The board opens by itself then. If it is open behind other tabs, it comes to the front, as long as "Use my signed-in Chrome" is on.
It doesn't matter how long the laptop was closed: what you sent before you opened it has waited. Your messages hang from a line as you wrote them, fold into kites once their
jobs are known, and fall when they are done. What is left at the end is yours, with a button that starts it.

- **Short notes are enough.** "bijli bill", "cancel netflix" or a link alone is work: the bill gets ready to pay, the link is read for you.
  If a note says too little, you get one question. "Could you send a photo of it?" is answered by the photo alone.
- **No note is lost.** What only you can do, such as "gym", "milk eggs bread" or "dentist", goes on your list with a button to tick it off, and a
  last date such as "friday" brings it back in time. If nobody can tell what "wifi" means, the bot says so and keeps it too.
- **A picture or a PDF is read first**, so its job is called "Pay the electricity bill" and not "the photo". A note and the picture you
  forwarded with it are one message. For a made-up bill, amount, last date and reminder were ready 12 to 18 seconds after the start.
- **Times count from when you wrote it.** "Tomorrow" means the day after you sent it, not the day after you opened the laptop.
- **A reminder whose time has passed** rings at once, says what time it was for, and asks what to do.
- **Something that repeats** isn't lost. A daily reminder that was missed rings when you open the laptop, if it is still the same day.
  A daily job that was missed starts once, up to 12 hours late.
- **A last date that has passed** means it asks if you still want it before it does anything.
- **An old "yes" or "status"** is ignored. A yes only ever answers the question that is open.
- A message that was dealt with is written down, so a restart doesn't do it twice.

`kitefall login on` starts Kitefall by itself when you log in. `kitefall login off` ends that.

## Lists and reminders don't wait

With a Kitefall server that has a Sarvam key, these are answered in the Telegram chat while the laptop is closed:

- **A list that fills up over the week.** Send "add sugar to my list" or "tea is finished" when it comes to mind. "What's on my list?" shows it. At the weekend, say "order my list", and the laptop takes all of it along as one job when it opens. It asks once if you need it now or if two days is okay, then fills the cart. Things leave the list once that job worked. The laptop and the phone use the same list, and it is kept on the server.
- **A reminder at its time.** "Remind me at 9 to take my medicine" comes at 9 with a button to tick it off. What you ticked off isn't asked again when the laptop opens.

Without a server, the lists are kept on the laptop, and what you send waits until it is on.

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

- Lists and reminders with the laptop closed passed our tests against a stand-in for Telegram. They have not been tried from a real phone yet.
- Waking up was tested by freezing Kitefall while its connection was open, which is what closing the lid does. A real night's sleep, with the Wi-Fi coming back late, is not tested yet.
