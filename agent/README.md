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

Files go in `~/Kitefall`. To use another folder, set `KITEFALL_FOLDER`. Run `npm test` for the tests.

## How it uses Sarvam

- **Saaras** turns voice notes into text.
- **Sarvam 105B** splits a message into jobs.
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
- **The control page** only answers this laptop, and only its own page and this extension can give orders.

Known limits: a page that sends data with a script instead of a form is only caught by its button's wording, and the check
for commands that delete files covers the common ones. What the agent reads is sent to Sarvam to decide the next step.
