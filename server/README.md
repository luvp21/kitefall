# The Kitefall server

It is the one that listens to the Telegram bot. When your laptop is on, it passes messages on at once. When the laptop is off, it keeps them, tells you so, and hands them over when the laptop is back. One server is enough for many people, and nobody needs to make a bot of their own.

```
your phone  →  Telegram  →  this server  ⇄  your laptop
```

The laptop always calls the server, never the other way round, so nothing on the laptop can be reached from outside. The work itself still happens on the laptop. The server runs no jobs, and has no Sarvam key.

## Who gets what

- Each laptop gets a key of its own the first time. The server only stores a hash of it.
- Kitefall shows a link on the laptop. Whoever opens it connects their chat to that laptop. The link works once.
- For the laptop, the server looks like Telegram, but every request is limited to its own user's chat. Only the few requests it needs are let through, with only the fields it needs.
- `/disconnect` in the chat ends it, and deletes everything that was waiting.

## What it can see

The server has to read a message to list it, so whoever runs it could read what goes through. It is not end-to-end encrypted, and Telegram bots can't be. What it does about that:

- Waiting messages are encrypted on the disk, so a copy of the database says nothing without the server's secret.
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

The second one also puts `KITEFALL_SERVER=https://<domain>` in the laptop's `.env`. Only one of the two can listen to the bot, and the laptop then leaves it to the server. Keep `/etc/kitefall/server.env` safe: with another secret, messages that are waiting can't be opened.

## Limits

Up to 100 waiting messages for each person, files up to 20 MB, and about three messages a second from one laptop. It is one program with one database file, so it runs on one machine.
