#!/bin/bash
# Runs on the server, as root, from an unpacked release: setup.sh <release folder> [phone server]
# Made for a fresh Ubuntu 24.04 that does nothing else. Both programs only listen to the machine itself.
set -euo pipefail
release="$1"; phone="${2:-}"
[[ "$phone" =~ ^(https://[a-z0-9.-]+)?$ ]] || { echo "That is not a phone server: $phone" >&2; exit 1; }
base=/opt/kitefall-live; tools="$base/tools"; settings=/etc/kitefall-live/live.env; door=/etc/kitefall-live/door.env
export DEBIAN_FRONTEND=noninteractive

if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

wanted=(bubblewrap curl ca-certificates xz-utils apparmor apparmor-profiles python3-venv poppler-utils ffmpeg libreoffice-writer libreoffice-calc libreoffice-impress fonts-noto-core)
if ! dpkg -s "${wanted[@]}" > /dev/null 2>&1; then apt-get update -qq; apt-get install -y -qq "${wanted[@]}" > /dev/null; fi
if ! command -v google-chrome > /dev/null; then
  folder="$(mktemp -d)"; chmod 755 "$folder"
  curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o "$folder/chrome.deb"
  apt-get install -y -qq "$folder/chrome.deb" > /dev/null; rm -r "$folder"
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' 2> /dev/null; then
  folder="$(mktemp -d)"; site=https://nodejs.org/dist/latest-v24.x
  curl -fsSL "$site/SHASUMS256.txt" -o "$folder/sums"
  name="$(grep -oE 'node-v24[0-9.]+-linux-x64\.tar\.xz$' "$folder/sums")"
  curl -fsSL "$site/$name" -o "$folder/$name"
  (cd "$folder" && grep " $name\$" sums | sha256sum -c --quiet -)
  tar -C /usr/local --strip-components=1 -xJf "$folder/$name"; rm -r "$folder"
fi
rule=bwrap-userns-restrict
if [ ! -f "/etc/apparmor.d/$rule" ]; then
  cp "/usr/share/apparmor/extra-profiles/$rule" /etc/apparmor.d/ && apparmor_parser -r "/etc/apparmor.d/$rule"
fi

id kitefall-live > /dev/null 2>&1 || useradd --system --home /var/lib/kitefall-live --shell /usr/sbin/nologin kitefall-live
id kitefall-chat > /dev/null 2>&1 || useradd --system --home /var/lib/kitefall-chat --shell /usr/sbin/nologin kitefall-chat
install -d -m 755 "$base" "$base/releases" "$tools"
install -d -m 700 /etc/kitefall-live
HOME="$tools" sh "$release/agent/sandbox/setup.sh" > /dev/null
for part in agent live site; do (cd "$release/$part" && npm ci --omit=dev --no-audit --no-fund --ignore-scripts --silent); done
chown -R root:root "$release" "$tools" && chmod -R go-w,a+rX "$release" "$tools"
[ -f "$settings" ] || (umask 077; printf 'SARVAM_API_KEY=\n' > "$settings")
# Every task costs something, so only people with the link may start one. live/deploy/door.sh shows the link, or makes a new one.
grep -q '^LIVE_KEY=.' "$door" 2> /dev/null || (umask 077; printf 'LIVE_KEY=%s\n' "$(openssl rand -hex 8)" >> "$door")

cat > /etc/systemd/system/kitefall-live.service <<UNIT
[Unit]
Description=Kitefall for people who try it on the website
After=network-online.target
Wants=network-online.target

[Service]
User=kitefall-live
WorkingDirectory=$base/current/live
Environment=NODE_ENV=production LANG=C.UTF-8 LIVE_PLACES=2 LIVE_FOLDER=/var/lib/kitefall-live/visits LIVE_WAITLIST=/var/lib/kitefall-live/waitlist.json
Environment=KITEFALL_TOOLBOX=$tools/.kitefall/toolbox KITEFALL_SERVER=$phone
EnvironmentFile=$settings
EnvironmentFile=$door
ExecStart=/usr/local/bin/node src/main.ts
Restart=always
RestartSec=5
TimeoutStopSec=20
StateDirectory=kitefall-live
StateDirectoryMode=0700
MemoryMax=1500M
TasksMax=1200
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
InaccessiblePaths=/etc/kitefall-live
# A web page must never lead a visitor to the cloud's own addresses or to other machines nearby.
IPAddressDeny=169.254.0.0/16 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 fe80::/10 fc00::/7

[Install]
WantedBy=multi-user.target
UNIT
# The owner's own Kitefall, for their chat while their laptop is off. It has a user of its own, so nobody who visits can reach it.
# Everything it was sent and made is erased when it stops, and at least twice a day. It is started and stopped with live/deploy/chat.sh.
cat > /etc/systemd/system/kitefall-chat.service <<UNIT
[Unit]
Description=Kitefall for the owner's chat, while their laptop is off
After=network-online.target
Wants=network-online.target
ConditionPathExists=/etc/kitefall-live/chat.env

[Service]
User=kitefall-chat
WorkingDirectory=$base/current/agent
Environment=NODE_ENV=production LANG=C.UTF-8 TZ=Asia/Kolkata HOME=/var/lib/kitefall-chat KITEFALL_AWAY=1 KITEFALL_HEADLESS=1 KITEFALL_SCREEN=1440x900
Environment=KITEFALL_PORT=4711 KITEFALL_FILES_PORT=4712 KITEFALL_FOLDER=/var/lib/kitefall-chat/Work
EnvironmentFile=$settings
EnvironmentFile=-/etc/kitefall-live/chat.env
ExecStartPre=/bin/bash $base/current/live/deploy/fresh-home.sh /var/lib/kitefall-chat $tools/.kitefall/toolbox
ExecStart=/usr/local/bin/node src/main.ts
ExecStopPost=/usr/bin/find /var/lib/kitefall-chat -mindepth 1 -delete
Restart=always
RestartSec=5
RuntimeMaxSec=12h
TimeoutStopSec=20
StateDirectory=kitefall-chat
StateDirectoryMode=0700
UMask=0077
MemoryMax=900M
TasksMax=600
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
InaccessiblePaths=/etc/kitefall-live
IPAddressDeny=169.254.0.0/16 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 fe80::/10 fc00::/7

[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/kitefall-site.service <<UNIT
[Unit]
Description=Kitefall website
After=network-online.target

[Service]
DynamicUser=true
CacheDirectory=kitefall-site
BindPaths=/var/cache/kitefall-site:$base/current/site/.next/cache
WorkingDirectory=$base/current/site
Environment=NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
ExecStart=/usr/local/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100
Restart=always
RestartSec=5
MemoryMax=400M
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
InaccessiblePaths=/etc/kitefall-live

[Install]
WantedBy=multi-user.target
UNIT
install -d "$release/site/.next/cache"
ln -sfn "$release" "$base/current"
systemctl daemon-reload
systemctl enable --quiet kitefall-live kitefall-site
systemctl restart kitefall-site
if grep -q '^SARVAM_API_KEY=.' "$settings"; then systemctl restart kitefall-live; else echo "It needs the key now: live/deploy/set-key.sh"; fi
if systemctl is-active --quiet kitefall-chat; then systemctl restart kitefall-chat; fi
# Three releases are kept, to be able to go back.
ls -1d "$base"/releases/* | head -n -3 | xargs -r rm -r
echo "This release is in place: $release"
