#!/bin/bash
# An empty home for one run of the owner's Kitefall on the server: fresh-home.sh <home> <toolbox>
set -euo pipefail
find "$1" -mindepth 1 -delete
mkdir -p "$1/.kitefall" "$1/Work"
printf '{"isVoiceOn":false}' > "$1/.kitefall/settings.json"
ln -s "$2" "$1/.kitefall/toolbox"
