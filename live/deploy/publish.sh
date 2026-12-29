#!/bin/bash
# Makes the website public under an address that already points to the server: live/deploy/publish.sh ubuntu@<address> <domain>
# Ports 80 and 443 have to be open. To take it offline: ssh ubuntu@<address> sudo systemctl disable --now caddy
set -euo pipefail
[ $# -eq 2 ] && [[ "$2" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Use: $0 user@address domain" >&2; exit 1; }
[ "$(getent ahostsv4 "$2" | awk 'NR==1{print $1}')" = "${1#*@}" ] || { echo "$2 doesn't point to ${1#*@} yet, so nothing was changed" >&2; exit 1; }
ssh "$1" "sudo bash -s '$2'" <<'THERE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
if ! command -v caddy > /dev/null; then
  ln -sf /dev/null /etc/systemd/system/caddy.service && systemctl daemon-reload
  apt-get install -y -qq caddy > /dev/null
  rm /etc/systemd/system/caddy.service && systemctl daemon-reload
fi
cat > /etc/caddy/Caddyfile <<CADDY
$1 {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	header -Server
	# Straight to the live version, so that it sees who is asking. Through the website everyone would have one address.
	handle_path /live/* {
		reverse_proxy 127.0.0.1:4700 {
			flush_interval -1
		}
	}
	# Single files for the owner's chat, under names nobody can guess, for five minutes each.
	handle_path /files/* {
		reverse_proxy 127.0.0.1:4712
	}
	handle {
		reverse_proxy 127.0.0.1:3100
	}
}
CADDY
caddy validate --config /etc/caddy/Caddyfile > /dev/null 2>&1
systemctl enable --quiet caddy && systemctl reload-or-restart caddy
THERE
for _ in $(seq 12); do curl -fsS -m 5 -o /dev/null "https://$2/try" 2> /dev/null && { echo "It is public: https://$2/try"; exit 0; }; sleep 5; done
echo "It doesn't answer yet. Look with: ssh $1 sudo journalctl -u caddy -n 20" >&2; exit 1
