# Kitefall

Let go of everything you've been putting off. Say it once, in Hindi, Hinglish or English, and Kitefall does up to four jobs at
once on your own laptop. It asks before anything final.

- **`agent/`** runs on your Ubuntu laptop: it splits what you said into jobs, works in Chrome and a sandboxed folder, and keeps
  the history. Start with [its README](agent/README.md).
- **`studio/`** is the interface: the live board, the task history, the Chrome side panel and the website.
- **`web/`** and **`android/`** hold Bada Bhai, an earlier shopping advisor from the same project.

## Quick start

You need Ubuntu, Node.js 24, Google Chrome, Bubblewrap and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
cp .env.example .env          # then add your SARVAM_API_KEY
(cd studio && npm install && npm run build)
cd agent && npm install && npm start
```

Open http://127.0.0.1:4747. If the page says Ubuntu is blocking the sandbox, follow
[Allow the sandbox](agent/README.md#allow-the-sandbox).

## The website

`studio/site/` holds the landing, showcase and install pages. In `studio/`, run `npm run dev:site` to work on them and
`npm run build:site` to build them into `studio/dist/site`. The pictures and films come from a real run.
