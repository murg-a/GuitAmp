#!/bin/bash
# Doppio clic su questo file (macOS) per avviare GuitAmp in locale.
cd "$(dirname "$0")" || exit 1
PORT=8000
URL="http://localhost:$PORT"

if command -v python3 >/dev/null 2>&1; then
  echo "GuitAmp in esecuzione su $URL (chiudi questa finestra per fermarlo)"
  (sleep 1 && open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL") &
  python3 -m http.server "$PORT"
elif command -v npx >/dev/null 2>&1; then
  echo "GuitAmp in esecuzione su $URL (chiudi questa finestra per fermarlo)"
  (sleep 2 && open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL") &
  npx --yes http-server -p "$PORT" -c-1 .
else
  echo "Serve python3 (installa i Command Line Tools con: xcode-select --install) oppure Node.js."
  read -r -p "Premi Invio per chiudere"
fi
