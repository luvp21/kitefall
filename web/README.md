# Bada Bhai web app

*Not part of [Kitefall](../README.md). This is an earlier app, kept here because its Android version uses it.*

Live at https://bada-bhai.vercel.app

Tell Bada Bhai what you want to buy. He asks up to three questions, checks prices and gives an honest verdict:
buy, switch, wait or skip.

## Savings goal

Set a goal, such as "Goa trip, ₹20,000". After a verdict you can commit to the cheaper offer or to not buying, and that
amount is added to your savings. Nothing counts until you choose it, and you can take it back.

The ledger stays on the device, so the website and the Android app each keep their own. When Bada Bhai decides, the goal's
name, target and total saved are sent with the question so that he can mention it. They aren't stored on the server.

## Set up

1. Install Node.js 22 or later.
2. In the project root, copy `.env.example` to `.env` and add your keys. `SERPAPI_API_KEY` is optional. Without it,
   Bada Bhai says that live prices weren't checked.
3. In this folder, link the keys and start the app:

   ```bash
   ln -sf ../.env .env.local
   npm install
   npm run dev
   ```

Run `npm test` for the unit tests and `npm run typecheck` for type checks.

## Put it online

The live site runs on Vercel, in Mumbai. After `vercel link`, add `SARVAM_API_KEY` and `SERPAPI_API_KEY` with
`vercel env add <name> production --sensitive`, then run `vercel deploy --prod`. `vercel link` rewrites `.env.local`, so
remove that link to `.env` first and put it back afterwards.

Daily limits in `src/lib/limits.ts` protect the credits. Price lookups are shared for six hours.

## How it uses Sarvam

- **Sarvam 105B** (`sarvam-105b-conversations`) reads facts from the chat and writes the replies.
- **Saaras** turns voice notes into text, and **Bulbul** speaks the replies. Recordings are never stored.
- **Token Factory** (`gemma4`) reads cart screenshots. Pictures are never stored.
- **Sarvam Prism** picks the verdict and gives its probability.

Replies are checked in code: if one mentions a price that wasn't given or fetched, it's replaced.
