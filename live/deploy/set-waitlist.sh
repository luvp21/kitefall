#!/bin/bash
# Sends you a Telegram message for everyone who joins the waitlist: live/deploy/set-waitlist.sh ubuntu@<address>
# It copies the bot's token from this laptop's .env and your chat's number to the server, without showing them.
set -euo pipefail
[ $# -eq 1 ] || { echo "Use: $0 user@address" >&2; exit 1; }
cd "$(dirname "$0")/../.."
token="$(sed -n 's/^TELEGRAM_BOT_TOKEN=//p' .env | tr -d "\"' \r")"
[[ "$token" =~ ^[0-9]+:[A-Za-z0-9_-]{20,}$ ]] || { echo "There is no TELEGRAM_BOT_TOKEN in .env" >&2; exit 1; }
chat="$(node -p 'Number(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).owner) || ""' "$HOME/.kitefall/telegram.json" 2> /dev/null || true)"
[[ "$chat" =~ ^[0-9]+$ ]] || { echo "Connect Telegram to Kitefall on this laptop first" >&2; exit 1; }
# The address with the token goes in through a file nobody else sees, so it isn't in the list of running programs.
said="$(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" | curl -sS -m 20 -K - --data-urlencode "chat_id=$chat" --data-urlencode "text=This chat will hear about everyone who joins the Kitefall waitlist." || true)"
[[ "$said" == '{"ok":true'* ]] || { echo "Telegram didn't take a test message, so nothing was changed" >&2; exit 1; }
printf 'WAITLIST_BOT_TOKEN=%s\nWAITLIST_CHAT=%s\n' "$token" "$chat" | ssh "$1" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall-live/door.env
  { grep -v "^WAITLIST_" "$file" || true; cat; } > "$file.new"
  mv "$file.new" "$file"; systemctl restart kitefall-live; sleep 3; systemctl is-active --quiet kitefall-live'"'"
echo "Done. A test message is in your Telegram, and new people on the waitlist come to the same chat."
