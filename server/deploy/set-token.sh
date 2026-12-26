#!/bin/bash
# Copies the bot's token from this laptop's .env to the server, without showing it, and lets this laptop use the server:
# server/deploy/set-token.sh ubuntu@<address> <domain>
# To go back, stop the server and empty KITEFALL_SERVER in .env, as only one of the two can listen to the bot.
set -euo pipefail
[ $# -eq 2 ] || { echo "Use: $0 user@address domain" >&2; exit 1; }
host="$1"; address="https://$2"
cd "$(dirname "$0")/../.."
token="$(sed -n 's/^TELEGRAM_BOT_TOKEN=//p' .env | tr -d "\"' \r")"
[[ "$token" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "There is no bot token in .env" >&2; exit 1; }
curl -sS -m 10 -o /dev/null "$address" || { echo "$address can't be reached yet, so nothing was changed" >&2; exit 1; }
printf '%s' "$token" | ssh "$host" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall/server.env; token="$(cat)"
  { grep -v "^TELEGRAM_BOT_TOKEN=" "$file"; printf "TELEGRAM_BOT_TOKEN=%s\n" "$token"; } > "$file.new"
  mv "$file.new" "$file"; systemctl restart kitefall; sleep 3; systemctl is-active kitefall'"'"

curl -fsS -m 10 -o /dev/null "$address/health" || { echo "The server did not start. Look with: ssh $host sudo journalctl -u kitefall -n 20" >&2; exit 1; }
fresh="$(mktemp .env.XXXXXX)"
{ grep -v '^KITEFALL_SERVER=' .env; printf 'KITEFALL_SERVER=%s\n' "$address"; } > "$fresh"
chmod 600 "$fresh" && mv "$fresh" .env
echo "Done. Start Kitefall again, and open the link it shows on your phone."
