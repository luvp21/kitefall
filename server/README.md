# The Kitefall server

It is the one that listens to the Telegram bot. When your laptop is on, it passes messages on at once. When the laptop is off, it keeps them, tells you so, and hands them over when the laptop is back. One server is enough for many people, and nobody needs to make a bot of their own.

```
your phone  →  Telegram  →  this server  ⇄  your laptop
```

The laptop always calls the server, never the other way round, so nothing on the laptop can be reached from outside. The work itself still happens on the laptop. The server runs no jobs.

## What it does by itself

Two things need no laptop, so the server does them while yours is off:

- **Running lists.** "Add sugar to my list", "shampoo khatam ho gaya, list me daal do", "what's on my list?", "take tea off". The lists are kept here and not on the laptop, so the phone and the laptop always have the same one. "Order my list" waits for the laptop, which takes the whole list along.
- **Reminders.** "Remind me at 9 to take my medicine" comes in the chat at 9, also if the laptop stays off. The laptop passes on the reminders it knows of too, for the next 14 days. While it is on, it speaks up itself.

For this the server needs a Sarvam key of its own. Without one, both simply wait for the laptop like everything else.

## Who gets what

- Each laptop gets a key of its own the first time. The server only stores a hash of it.
- Kitefall shows a link on the laptop. Whoever opens it connects their chat to that laptop. The link works once.
- For the laptop, the server looks like Telegram, but every request is limited to its own user's chat. Only the few requests it needs are let through, with only the fields it needs.
- `/disconnect` in the chat ends it, and deletes everything that was waiting, with the lists and reminders.

## What it can see

The server has to read a message to list it, so whoever runs it could read what goes through. It is not end-to-end encrypted, and Telegram bots can't be. What it does about that:

- Waiting messages are encrypted on the disk, so a copy of the database says nothing without the server's secret.
- Lists and reminders are encrypted in the same way. A list stays until you take things off it or they were ordered.
- While the laptop is off, a text that may be about a list or a reminder is read by a Sarvam model. Other messages just wait.
- A message is deleted once the laptop has dealt with it, and after 14 days at the latest.
- Photos, voice notes and files are not stored. They go straight through.
- Messages are never written to the log.

## Try it here

```bash
cd server && npm install
printf 'KITEFALL_SECRET=%s\nTELEGRAM_BOT_TOKEN=\n' "$(openssl rand -hex 32)" > .env    # then add the token from @BotFather
npm start
```

Put `KITEFALL_SERVER=http://127.0.0.1:3010` in the laptop's `.env` and start Kitefall. `npm test` runs the tests, with the laptop's real code against a stand-in for Telegram.

## Put it on a server

It needs Linux with systemd, Node 24 and Caddy, and a domain that points there. It uses about 115 MB of memory, is held under 260 MB, and can share a machine with other things.

```bash
server/deploy/deploy.sh ubuntu@<address> <domain>       # the same command installs a new version later
server/deploy/set-token.sh ubuntu@<address> <domain>    # copies the bot's token from .env here to the server
```

```bash
server/deploy/set-key.sh ubuntu@<address>               # copies the Sarvam key, for lists and reminders
```

`set-token.sh` also puts `KITEFALL_SERVER=https://<domain>` in the laptop's `.env`. Only one of the two can listen to the bot, and the laptop then leaves it to the server. Keep `/etc/kitefall/server.env` safe: with another secret, messages that are waiting can't be opened.

## Limits

Up to 100 waiting messages for each person, files up to 20 MB, and about three messages a second from one laptop. It is one program with one database file, so it runs on one machine. Its clock is set to India (`TZ` in `deploy/setup.sh`), and "at 9" means that. Voice notes, and what you send on WhatsApp, still wait for the laptop.
