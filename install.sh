#!/usr/bin/env bash
# Sets up Kitefall on Ubuntu or a Mac. It says what it will change and asks first. Running it again only does what is missing.
# Options: --yes answers yes to every question, --no-documents leaves out the document and video tools.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
own="$HOME/.kitefall"
log="$own/install.log"
node_site="https://nodejs.org/dist/latest-v24.x"
chrome_deb="https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb"
sandbox_rule="bwrap-userns-restrict"
sure=no
documents=ask
for option in "$@"; do
  case "$option" in
    --yes) sure=yes ;;
    --no-documents) documents=no ;;
    *) echo "There is no option $option. Use --yes or --no-documents." >&2; exit 2 ;;
  esac
done

is_mac() { [ "$(uname -s)" = Darwin ]; }
has() { command -v "$1" >/dev/null 2>&1; }
say() { printf '\n%s\n' "$1"; }
stop() { printf '\n%s\n' "$1" >&2; exit 1; }
agrees() {
  [ "$sure" = no ] || return 0
  local answer
  printf '%s [Y/n] ' "$1"
  read -r answer || stop "No answer came. Run this in a terminal, or add --yes."
  case "$answer" in [nN]*) return 1 ;; *) return 0 ;; esac
}
# Shows one line for each long step. What it printed is kept in the log, and shown only if it fails.
quietly() {
  local title="$1"; shift
  printf '  %s\n' "$title"
  "$@" >>"$log" 2>&1 || { tail -n 20 "$log" >&2; stop "That didn't work: $title. Everything it said is in $log. Put it right and run this again."; }
}

has_node() { "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' >/dev/null 2>&1; }
sandbox_works() { is_mac || bwrap --ro-bind / / true >/dev/null 2>&1; }
has_chrome() { if is_mac; then [ -d "/Applications/Google Chrome.app" ]; else has google-chrome; fi; }

missing_packages() {
  local package
  for package in "$@"; do dpkg -s "$package" 2>/dev/null | grep -q '^Status: install ok installed' || printf '%s ' "$package"; done
}
find_missing() {
  packages=""
  if is_mac; then
    has ffmpeg || packages="ffmpeg "
    [ "$documents" = no ] || { has uv || packages+="uv "; has pdftoppm || packages+="poppler "; }
  else
    local wanted=(bubblewrap curl ca-certificates xz-utils alsa-utils)
    sandbox_works || wanted+=(apparmor apparmor-profiles)
    [ "$documents" = no ] || wanted+=(python3-venv poppler-utils ffmpeg libreoffice-writer libreoffice-calc libreoffice-impress)
    packages="$(missing_packages "${wanted[@]}")"
  fi
}

needs_password() { ! is_mac && { [ -n "$packages" ] || ! has_chrome || ! sandbox_works; }; }

show_plan() {
  say "Kitefall will be set up in $here."
  [ -z "$packages" ] || echo "  Install with $(is_mac && echo Homebrew || echo "apt, which asks for your password"): $packages"
  has_chrome || echo "  Install Google Chrome"
  [ -n "$node" ] || echo "  Put its own Node.js 24 in $own/node, away from any you have"
  sandbox_works || echo "  Allow Bubblewrap to make sandboxes, with the rule Ubuntu ships for it"
  [ "$documents" = no ] || [ -x "$own/toolbox/bin/markitdown" ] || echo "  Put the document and video tools in $own/toolbox, about 400 MB"
  echo "  Build the app, and add the command kitefall to $HOME/.local/bin"
}

install_packages() {
  [ -n "$packages" ] || return 0
  # The names are ours and have no spaces, so splitting them is meant.
  # shellcheck disable=SC2086
  if is_mac; then quietly "Installing $packages" brew install $packages
  else
    quietly "Asking Ubuntu for its list of packages" sudo apt-get update
    quietly "Installing $packages" sudo apt-get install -y $packages
  fi
}
install_chrome() {
  ! has_chrome || return 0
  if is_mac; then quietly "Installing Google Chrome" brew install --cask google-chrome; return; fi
  [ "$(uname -m)" = x86_64 ] || stop "Google has no Chrome for this processor here. Install it yourself, then run this again."
  local folder; folder="$(mktemp -d)"
  quietly "Downloading Google Chrome" curl -fsSL "$chrome_deb" -o "$folder/chrome.deb"
  # apt reads the file as its own user, so that user has to be able to get to it.
  chmod 755 "$folder"; chmod 644 "$folder/chrome.deb"
  quietly "Installing Google Chrome" sudo apt-get install -y "$folder/chrome.deb"
  rm -r "$folder"
}
sum_of() { if has sha256sum; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
install_node() {
  [ -z "$node" ] || return 0
  local system processor folder line name
  system="$(is_mac && echo darwin || echo linux)"
  case "$(uname -m)" in x86_64) processor=x64 ;; arm64 | aarch64) processor=arm64 ;; *) stop "There is no Node.js 24 for this processor." ;; esac
  folder="$(mktemp -d)"
  quietly "Looking up Node.js 24" curl -fsSL "$node_site/SHASUMS256.txt" -o "$folder/sums"
  line="$(grep -E " node-v24[0-9.]+-$system-$processor\.tar\.gz$" "$folder/sums" || true)"
  [ -n "$line" ] || stop "Node.js 24 could not be found on nodejs.org."
  name="${line##* }"
  quietly "Downloading Node.js 24" curl -fsSL "$node_site/$name" -o "$folder/$name"
  [ "$(sum_of "$folder/$name")" = "${line%% *}" ] || stop "The Node.js download is damaged, so it was not used. Run this again."
  mkdir "$folder/node"
  quietly "Unpacking Node.js 24" tar -xzf "$folder/$name" -C "$folder/node" --strip-components 1
  rm -rf "$own/node"
  mv "$folder/node" "$own/node"
  rm -r "$folder"
  node="$own/node/bin/node"
}
allow_sandbox() {
  ! sandbox_works || return 0
  local rule="/usr/share/apparmor/extra-profiles/$sandbox_rule"
  if [ -f "$rule" ]; then
    quietly "Allowing the sandbox" sudo cp "$rule" /etc/apparmor.d/
    quietly "Turning that rule on" sudo apparmor_parser -r "/etc/apparmor.d/$sandbox_rule"
  fi
  sandbox_works || echo "  The sandbox is still blocked, so Kitefall can't write files yet. See “Allow the sandbox” in agent/README.md."
}

# A key is typed unseen, never shown and never logged. Only this user can read the file.
add_key() {
  local env="$here/.env" key fresh
  [ -f "$env" ] || (umask 077 && cp "$here/.env.example" "$env")
  chmod 600 "$env"
  ! grep -qE '^SARVAM_API_KEY=.' "$env" || return 0
  [ "$sure" = no ] || return 0
  say "Kitefall thinks and speaks with Sarvam. Make a key at https://indus.sarvam.ai/key-management"
  printf 'Paste it here, it stays hidden (or press Enter to add it later): '
  read -rs key || key=""
  echo
  [ -n "$key" ] || return 0
  case "$key" in *[!A-Za-z0-9_-]*) echo "  That doesn't look like a key, so it was not saved. Put it in .env after SARVAM_API_KEY="; return 0 ;; esac
  fresh="$(mktemp "$here/.env.XXXXXX")"
  KEY="$key" awk '/^SARVAM_API_KEY=/ { print "SARVAM_API_KEY=" ENVIRON["KEY"]; next } { print }' "$env" >"$fresh"
  mv "$fresh" "$env"
  echo "  Saved in .env"
}

build() {
  local folder
  PATH="$(dirname "$node"):$PATH"
  for folder in studio agent; do quietly "Getting what $folder needs" npm --prefix "$here/$folder" ci --no-audit --no-fund; done
  quietly "Building the board and the side panel" npm --prefix "$here/studio" run build
  [ "$documents" = no ] || quietly "Getting the document and video tools" sh "$here/agent/sandbox/setup.sh"
}
add_command() {
  mkdir -p "$HOME/.local/bin"
  ln -sfn "$here/kitefall" "$HOME/.local/bin/kitefall"
  case ":$path_before:" in *":$HOME/.local/bin:"*) start=kitefall ;; *) start="$here/kitefall" ;; esac
}

[ "$(id -u)" != 0 ] || stop "Run this as yourself, without sudo. It asks for your password when Ubuntu needs it."
is_mac || has apt-get || stop "Kitefall can be set up on Ubuntu and macOS. This looks like something else."
path_before="$PATH"
mkdir -p "$own"
chmod 700 "$own"
: >"$log"

[ "$documents" != ask ] || { agrees "Add the tools for documents, slides, PDFs and videos?" && documents=yes || documents=no; }
node=""
for candidate in "$(command -v node || true)" "$own/node/bin/node"; do [ -n "$node" ] || [ -z "$candidate" ] || ! has_node "$candidate" || node="$candidate"; done
find_missing
if is_mac && ! has brew && { [ -n "$packages" ] || ! has_chrome; }; then stop "This Mac needs Homebrew first: https://brew.sh. Install it, then run this again."; fi
show_plan
agrees "Go ahead?" || stop "Nothing was changed."

say "Setting up. This can take several minutes."
if needs_password; then sudo -v || stop "Ubuntu didn't accept that password. Run this again."; fi
install_packages
install_chrome
install_node
allow_sandbox
build
add_command
add_key
if agrees "Start Kitefall by itself when you log in, so jobs you sent while the laptop was off get done?"; then PATH="$(dirname "$node"):$PATH" "$BASH" "$here/kitefall" login on; fi

say "Kitefall is ready."
grep -qE '^SARVAM_API_KEY=.' "$here/.env" || echo "  Add your Sarvam key to $here/.env first."
echo "  Start it:   $start"
echo "  Side panel: open chrome://extensions, turn on Developer mode, press Load unpacked and pick $here/agent/extension"
