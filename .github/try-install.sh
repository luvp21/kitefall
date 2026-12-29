#!/usr/bin/env bash
# What a new person does with the README, and then a look whether it works. Run it from the folder that holds kitefall/.
set -euo pipefail
cd "$HOME"
echo "node before: $(command -v node || echo none), Chrome before: $(command -v google-chrome || echo none)"
timeout 420 kitefall/install.sh --yes </dev/null || { echo "It failed or took too long. The end of its log:"; tail -n 40 ~/.kitefall/install.log; ps -ef | tail -n 30; exit 1; }
export PATH="$HOME/.kitefall/node/bin:$PATH"

echo "--- without a key it says what to do"
if kitefall/kitefall; then echo "It started without a key" >&2; exit 1; fi

echo "--- with one, the board opens"
SARVAM_API_KEY=not-a-real-key kitefall/kitefall quietly &
for _ in $(seq 40); do sleep 0.5; curl -sf http://127.0.0.1:4747/ | grep -q Kitefall && break; done
curl -sS -o /dev/null -w "board: %{http_code}\n" http://127.0.0.1:4747/
cat ~/.kitefall/started.log
grep -q "Kitefall is ready" ~/.kitefall/started.log
if grep -qi "sandbox" ~/.kitefall/started.log; then echo "The sandbox doesn't work" >&2; exit 1; fi
kill %1

echo "--- the sandbox and the document tools"
cd kitefall/agent
KITEFALL_TEST_TOOLS=1 node --test test/sandbox.test.ts test/system.test.ts

echo "--- a second time there is nothing left to do"
cd "$HOME"
kitefall/install.sh --yes </dev/null
