#!/bin/bash
# Copies the Sarvam key from this laptop's .env to the server, without showing it: server/deploy/set-key.sh ubuntu@<address>
# With it, the server keeps lists and reminds you while the laptop is off. Without it, that waits for the laptop.
set -euo pipefail
[ $# -eq 1 ] || { echo "Use: $0 user@address" >&2; exit 1; }
cd "$(dirname "$0")/../.."
key="$(sed -n 's/^SARVAM_API_KEY=//p' .env | tr -d "\"' \r")"
[[ "$key" =~ ^[A-Za-z0-9_-]{16,}$ ]] || { echo "There is no Sarvam key in .env" >&2; exit 1; }
printf '%s' "$key" | ssh "$1" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall/server.env; key="$(cat)"
  { grep -v "^SARVAM_API_KEY=" "$file"; printf "SARVAM_API_KEY=%s\n" "$key"; } > "$file.new"
  mv "$file.new" "$file"; systemctl restart kitefall; sleep 3; systemctl is-active --quiet kitefall'"'"
echo "Done. Lists and reminders work while the laptop is off."
