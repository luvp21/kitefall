#!/bin/bash
# Runs on the server, as root, from an unpacked release: setup.sh <release folder> [domain]
# Adds Kitefall next to whatever else runs there. Needs Node 24 and Caddy, and changes neither.
set -euo pipefail
release="$1"; domain="${2:-}"
[[ "$domain" =~ ^[a-z0-9.-]*$ ]] || { echo "That is not a domain: $domain" >&2; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || { echo "Node 24 or newer is needed" >&2; exit 1; }
command -v caddy > /dev/null || { echo "Caddy is needed" >&2; exit 1; }
port=3010

id kitefall > /dev/null 2>&1 || useradd --system --home /opt/kitefall --shell /usr/sbin/nologin kitefall
install -d -m 755 /opt/kitefall /opt/kitefall/releases
install -d -m 700 /etc/kitefall
(cd "$release/server" && npm ci --omit=dev --no-audit --no-fund --ignore-scripts)
# The laptop's code that is shared finds its packages here too.
ln -sfn ../server/node_modules "$release/agent/node_modules"
chown -R root:root "$release" && chmod -R go-w "$release"

# The secret opens the messages that wait. It is made once, and must never change.
settings=/etc/kitefall/server.env
if [ ! -f "$settings" ]; then
  (umask 077; printf 'KITEFALL_SECRET=%s\nTELEGRAM_BOT_TOKEN=\n' "$(openssl rand -hex 32)" > "$settings")
fi

cat > /etc/systemd/system/kitefall.service <<UNIT
[Unit]
Description=Kitefall server
After=network-online.target
Wants=network-online.target

[Service]
User=kitefall
WorkingDirectory=/opt/kitefall/current/server
Environment=NODE_ENV=production TZ=Asia/Kolkata PORT=$port KITEFALL_DATABASE=/var/lib/kitefall/kitefall.db
EnvironmentFile=$settings
ExecStart=$(command -v node) src/main.ts
Restart=always
RestartSec=5
StateDirectory=kitefall
StateDirectoryMode=0700
# It may never take the memory or processor of what else runs here.
MemoryHigh=200M
MemoryMax=260M
CPUWeight=50
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectControlGroups=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
UNIT
previous="$(readlink /opt/kitefall/current || true)"
ln -sfn "$release" /opt/kitefall/current
systemctl daemon-reload
systemctl enable --quiet kitefall

# A block of its own in Caddy, once the name points here. If the result is wrong in any way, the old file comes back.
caddyfile=/etc/caddy/Caddyfile
if [ -n "$domain" ] && ! grep -qF "$domain {" "$caddyfile"; then
  cp -p "$caddyfile" "$caddyfile.before-kitefall"
  printf '\n# Kitefall server\n%s {\n\treverse_proxy 127.0.0.1:%s\n\theader -Server\n}\n' "$domain" "$port" >> "$caddyfile"
  if ! caddy validate --config "$caddyfile" --adapter caddyfile > /dev/null 2>&1; then
    cp -p "$caddyfile.before-kitefall" "$caddyfile"
    echo "Caddy did not accept the new site, so nothing was changed there" >&2; exit 1
  fi
  systemctl reload caddy
fi

if ! grep -qE '^TELEGRAM_BOT_TOKEN=.+' "$settings"; then echo "Installed. It starts once it has the bot's token."; exit 0; fi
systemctl restart kitefall
for _ in $(seq 20); do
  if curl -fsS -m 2 "http://127.0.0.1:$port/health" > /dev/null 2>&1; then
    # The newest three stay, to go back to.
    ls -1dt /opt/kitefall/releases/*/ | tail -n +4 | xargs -r rm -rf
    echo "Kitefall is running."; exit 0
  fi
  sleep 1
done
echo "It did not start:" >&2; journalctl -u kitefall -n 15 --no-pager >&2
if [ -n "$previous" ] && [ -d "$previous" ]; then ln -sfn "$previous" /opt/kitefall/current; systemctl restart kitefall; echo "The earlier version is back." >&2; fi
exit 1
