#!/bin/bash
# Puts the website and the live version on a server: live/deploy/deploy.sh ubuntu@<address>
set -euo pipefail
[ $# -eq 1 ] || { echo "Use: $0 user@address" >&2; exit 1; }
host="$1"
cd "$(dirname "$0")/../.."
[ -d agent/ui ] || { echo "Build the board first: cd studio && npm run build" >&2; exit 1; }
(cd live && npm test > /dev/null 2>&1) || { echo "The tests fail, so nothing was sent. Run: cd live && npm test" >&2; exit 1; }
(cd site && npx next build > /dev/null) || { echo "The website could not be built, so nothing was sent." >&2; exit 1; }
rm -f site/AGENTS.md
phone="$(sed -n 's/^KITEFALL_SERVER=//p' .env 2> /dev/null | tr -d "\"' \r")"
release="/opt/kitefall-live/releases/$(date -u +%Y%m%d-%H%M%S)"
tar -cz --exclude=node_modules --exclude='.env*' --exclude='.next/cache' --exclude='.next/dev' --exclude=test --exclude=practice \
  agent live server/src/limits.ts server/package.json site/.next site/public site/next.config.ts site/package.json site/package-lock.json \
  | ssh "$host" "sudo mkdir -p '$release' && sudo tar -xz --no-same-owner -C '$release'"
ssh "$host" "sudo bash '$release/live/deploy/setup.sh' '$release' '$phone'"
