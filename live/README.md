# The live version

Runs the "Try it" page of the website. Everyone who tries Kitefall there gets one of their own: a program, a Chrome and a folder that only their visit can reach. It is stopped and erased after 30 minutes, when they ask for it, or 2 minutes after they left with no job going on.

```
cd live && npm install && npm start      # the service, on port 4700, with the keys in ../.env
cd site && npm run dev                   # the website, which passes /live on to it
```

It needs a Kitefall that is installed on the same machine (`./install.sh`).

| Setting | What it does | Usual |
|---|---|---|
| `LIVE_PLACES` | How many people can try it at the same time | 2 |
| `LIVE_PORT` | The port, only open to this machine | 4700 |
| `LIVE_FOLDER` | Where visits are kept while they last | `~/.cache/kitefall-live` |
| `LIVE_SERVER` | For the website: where this service runs | `http://127.0.0.1:4700` |
| `KITEFALL_SERVER` | The [phone server](../server/README.md), for the Telegram link | none |

## What keeps visitors apart

- The page can start a visit, give a task, answer, stop, look at the window, fetch a file and end the visit. No other part of the agent can be reached.
- The key of a visit is a cookie that scripts can't read and other websites can't send.
- The agent knows it has a visitor (`KITEFALL_VISIT=1`). The tools for folders outside the work folder, for tabs and for signing in don't exist then, whatever a website tells it. What needs an account is handed back as the step that is left.
- A visit has six tasks from the page, and one address can start five visits at once and one more every ten minutes.

On a server it runs as a user of its own that can read nothing else and can't reach private network addresses. All visits share that user, so the agent's sandbox is what separates its commands from the files of others.

## On a server

A fresh Ubuntu 24.04 with 2 GB of memory is enough for two visits at a time.

```
live/deploy/deploy.sh ubuntu@<address>     # builds the website here, then sets everything up there
live/deploy/set-key.sh ubuntu@<address>    # copies the Sarvam key from .env, without showing it
```

The website is then on port 3100 and the live version on 4700, both only for the machine itself. To look at it before it is public: `ssh -L 3200:127.0.0.1:3100 ubuntu@<address>`, then open http://localhost:3200/try.

To make it public, point a domain at the server, open ports 80 and 443, and run:

```
live/deploy/publish.sh ubuntu@<address> <domain>
```

For a new version, run `deploy.sh` again with the address in front, so that links and previews are right: `NEXT_PUBLIC_SITE_URL=https://<domain> live/deploy/deploy.sh ubuntu@<address>`. It ends the visits that are going on.
