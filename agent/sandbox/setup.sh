#!/bin/sh
# Puts the document and video tools in one folder, away from your own Python. Needs uv: https://docs.astral.sh/uv
set -eu
toolbox="$HOME/.kitefall/toolbox"
mkdir -p "$HOME/.kitefall"
[ -d "$toolbox" ] || uv venv --relocatable --python /usr/bin/python3 "$toolbox"
uv pip install --python "$toolbox/bin/python" -r "$(dirname "$0")/requirements.txt"
command -v soffice >/dev/null || echo "Install LibreOffice to see documents on the board: sudo apt install libreoffice"
command -v ffmpeg >/dev/null || echo "Install ffmpeg for recordings and videos: sudo apt install ffmpeg"
