#!/bin/bash
# Copies what WhatsApp needs from this laptop's .env to the server, without showing it: live/deploy/set-chat.sh ubuntu@<address> <domain>
# Then switch it on or off with live/deploy/chat.sh.
set -euo pipefail
[ $# -eq 2 ] && [[ "$2" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Use: $0 user@address domain" >&2; exit 1; }
cd "$(dirname "$0")/../.."
lines=""
for name in TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN KITEFALL_PHONE; do
  value="$(sed -n "s/^$name=//p" .env | tr -d "\"' \r")"
  [[ "$value" =~ ^[+A-Za-z0-9-]{8,}$ ]] || { echo "There is no $name in .env" >&2; exit 1; }
  lines+="$name=$value"$'\n'
done
printf '%sKITEFALL_FILES_ADDRESS=https://%s/files\n' "$lines" "$2" | ssh "$1" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall-live/chat.env; cat > "$file.new"; mv "$file.new" "$file"'"'"
echo "Done. The server has what it needs for WhatsApp. It isn't switched on yet."
