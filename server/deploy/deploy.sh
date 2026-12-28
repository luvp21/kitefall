#!/bin/bash
# Puts this version on a server: server/deploy/deploy.sh ubuntu@<address> [domain]
# Leave the domain out until it points to the server, as asking for a certificate too early fails.
set -euo pipefail
[ $# -ge 1 ] && [ $# -le 2 ] || { echo "Use: $0 user@address [domain]" >&2; exit 1; }
host="$1"; domain="${2:-}"
cd "$(dirname "$0")/../.."
(cd server && npm test > /dev/null 2>&1) || { echo "The tests fail, so nothing was sent. Run: cd server && npm test" >&2; exit 1; }
release="/opt/kitefall/releases/$(date -u +%Y%m%d-%H%M%S)"
tar -cz --exclude=node_modules --exclude='.env*' server/src server/deploy server/package.json server/package-lock.json agent/src/{key,language,lists,rota,sarvam,split,stream,visit,when}.ts agent/package.json \
  | ssh "$host" "sudo mkdir -p '$release' && sudo tar -xz --no-same-owner -C '$release'"
ssh "$host" "sudo bash '$release/server/deploy/setup.sh' '$release' '$domain'"
