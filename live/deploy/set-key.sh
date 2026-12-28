#!/bin/bash
# Copies the Sarvam key from this laptop's .env to the server, without showing it: live/deploy/set-key.sh ubuntu@<address>
set -euo pipefail
[ $# -eq 1 ] || { echo "Use: $0 user@address" >&2; exit 1; }
cd "$(dirname "$0")/../.."
key="$(sed -n 's/^SARVAM_API_KEY=//p' .env | tr -d "\"' \r")"
[[ "$key" =~ ^[A-Za-z0-9_-]{16,}$ ]] || { echo "There is no Sarvam key in .env" >&2; exit 1; }
printf '%s' "$key" | ssh "$1" 'sudo bash -c '"'"'
  set -euo pipefail; umask 077; file=/etc/kitefall-live/live.env; key="$(cat)"
  { grep -v "^SARVAM_API_KEY=" "$file" || true; printf "SARVAM_API_KEY=%s\n" "$key"; } > "$file.new"
  mv "$file.new" "$file"; systemctl restart kitefall-live; sleep 3; systemctl is-active --quiet kitefall-live'"'"
echo "Done. The key is on the server, and the live version runs."
