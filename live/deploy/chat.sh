#!/bin/bash
# Lets the server answer your WhatsApp chat, or stops it: live/deploy/chat.sh ubuntu@<address> on|off
# Only one Kitefall may answer at a time, so quit the one on the laptop before "on". "off" erases everything it was sent.
set -euo pipefail
[ $# -eq 2 ] && [[ "$2" =~ ^(on|off)$ ]] || { echo "Use: $0 user@address on|off" >&2; exit 1; }
if [ "$2" = off ]; then ssh "$1" sudo systemctl stop kitefall-chat; echo "The server left the chat, and what it had is erased."; exit 0; fi
if curl -fsS -m 2 -o /dev/null http://127.0.0.1:4747/ 2> /dev/null; then echo "Kitefall still runs on this laptop. Quit it first, or both would answer." >&2; exit 1; fi
ssh "$1" 'sudo systemctl start kitefall-chat && for _ in $(seq 30); do sudo journalctl -u kitefall-chat --since "-1min" -o cat | grep -q "^Kitefall is ready" && exit 0; sleep 1; done; sudo journalctl -u kitefall-chat -n 15 -o cat >&2; exit 1'
echo "The server answers your chat now."
