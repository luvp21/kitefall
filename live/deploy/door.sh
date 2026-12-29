#!/bin/bash
# Who may use the live version: live/deploy/door.sh ubuntu@<address> <domain> link|new|list
#   link  shows the link that lets people in
#   new   makes a new one, and the old one stops working
#   list  shows everyone on the waitlist
set -euo pipefail
[ $# -eq 3 ] && [[ "$2" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] && [[ "$3" =~ ^(link|new|list)$ ]] || { echo "Use: $0 user@address domain link|new|list" >&2; exit 1; }
ssh "$1" "sudo bash -s '$2' '$3'" <<'THERE'
set -euo pipefail
umask 077; door=/etc/kitefall-live/door.env; list=/var/lib/kitefall-live/waitlist.json
if [ "$2" = list ]; then
  [ -f "$list" ] || { echo "Nobody is on the waitlist yet."; exit 0; }
  /usr/local/bin/node -e 'for (const { at, email, wants } of JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))) console.log(new Date(at).toISOString().slice(0, 16).replace("T", " "), email, wants)' "$list"
  exit 0
fi
if [ "$2" = new ]; then
  { grep -v '^LIVE_KEY=' "$door" || true; printf 'LIVE_KEY=%s\n' "$(openssl rand -hex 8)"; } > "$door.new"
  mv "$door.new" "$door"; systemctl restart kitefall-live
fi
echo "https://$1/try?key=$(sed -n 's/^LIVE_KEY=//p' "$door")"
THERE
