# Kitefall agent

Hand over your pending work in one message or voice note. Kitefall splits it into jobs and does up to four at once on
your laptop, in Chrome and in a work folder. It asks before anything is submitted, sent, bought or deleted.

It is an early version for Ubuntu.

## Set up

1. Install Node.js 24 or later, Google Chrome and Bubblewrap (`sudo apt install bubblewrap`).
2. In the project root, copy `.env.example` to `.env` and add your `SARVAM_API_KEY`. `SERPAPI_API_KEY` is optional and adds
   Google search and Indian prices.
3. Build the app and the side panel, then start the agent:

   ```bash
   (cd studio && npm install && npm run build)
   cd agent && npm install && npm start
   ```

4. Open http://127.0.0.1:4747

### Allow the sandbox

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
