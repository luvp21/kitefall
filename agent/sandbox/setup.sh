#!/bin/sh
# Puts the document and video tools in one folder, away from your own Python.
set -eu
toolbox="$HOME/.kitefall/toolbox"
mkdir -p "$HOME/.kitefall"
# uv does the installing. Without one of your own, it gets a place in Kitefall's folder.
if ! command -v uv >/dev/null; then
  [ -x "$HOME/.kitefall/uv/bin/pip" ] || python3 -m venv "$HOME/.kitefall/uv"
  "$HOME/.kitefall/uv/bin/pip" install --quiet uv
  PATH="$HOME/.kitefall/uv/bin:$PATH"
fi
if [ "$(uname)" = Darwin ]; then
  # A Mac's own Python is too old, so uv fetches one into Kitefall's folder, where the sandbox can read it.
  export UV_PYTHON_INSTALL_DIR="$HOME/.kitefall/python"
  [ -d "$toolbox" ] || uv venv --relocatable --managed-python --python 3.13 "$toolbox"
  media="brew install ffmpeg"
  pages="brew install poppler"
  [ -d /Applications/LibreOffice.app ] || echo "Install LibreOffice to see documents on the board: brew install --cask libreoffice"
else
  [ -d "$toolbox" ] || uv venv --relocatable --python /usr/bin/python3 "$toolbox"
  media="sudo apt install ffmpeg"
  pages="sudo apt install poppler-utils"
  command -v soffice >/dev/null || echo "Install LibreOffice to see documents on the board: sudo apt install libreoffice"
fi
uv pip install --python "$toolbox/bin/python" -r "$(dirname "$0")/requirements.txt"
command -v pdftoppm >/dev/null || echo "Install Poppler to see PDFs on the board: $pages"
command -v ffmpeg >/dev/null || echo "Install ffmpeg for recordings and videos: $media"
