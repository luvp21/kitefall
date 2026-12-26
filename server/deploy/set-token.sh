#!/bin/bash
# Moves the bot's token from this laptop's .env to the server, without showing it: server/deploy/set-token.sh ubuntu@<address>
# After that, the server is the one that listens to the bot, so .env here gets KITEFALL_SERVER instead of the token.
set -euo pipefail
[ $# -eq 1 ] || { echo "Use: $0 user@address" >&2; exit 1; }
cd "$(dirname "$0")/../.."
token="$(sed -n 's/^TELEGRAM_BOT_TOKEN=//p' .env | tr -d "\"' \r")"
[[ "$token" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "There is no bot token in .env" >&2; exit 1; }
printf '%s' "$token" | ssh "$1" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall/server.env; token="$(cat)"
  { grep -v "^TELEGRAM_BOT_TOKEN=" "$file"; printf "TELEGRAM_BOT_TOKEN=%s\n" "$token"; } > "$file.new"
  mv "$file.new" "$file"; systemctl restart kitefall; sleep 3; systemctl is-active kitefall'"'"
