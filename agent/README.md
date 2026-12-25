# Bada Bhai agent

Hand over your pending work in one message or voice note. Bada Bhai splits it into jobs and does up to four at once on
your laptop, in Chrome and in a work folder. He asks before anything is submitted, sent, bought or deleted.

It is an early version for Ubuntu.

## Set up

1. Install Node.js 24 or later, Google Chrome and Bubblewrap (`sudo apt install bubblewrap`).
2. In the project root, copy `.env.example` to `.env` and add your `SARVAM_API_KEY`. `SERPAPI_API_KEY` is optional and gives him
   Google search and Indian prices.
3. In this folder, run:

   ```bash
   npm install
   npm start
   ```

4. Open http://127.0.0.1:4747

Files go in `~/BadaBhai`. To use another folder, set `BHAI_FOLDER`. Run `npm test` for the tests.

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
- **The control page** only answers this laptop.

Known limits: a page that sends data with a script instead of a form is only caught by its button's wording, and the check
for commands that delete files covers the common ones. What the agent reads is sent to Sarvam to decide the next step.
