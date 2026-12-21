#!/bin/bash
# Doppio clic su questo file (macOS) per avviare GuitAmp in locale.
cd "$(dirname "$0")" || exit 1
PORT=8000
URL="http://localhost:$PORT"

# Su un Mac appena installato /usr/bin/python3 esiste ma è solo un segnaposto
# che chiede di installare i Command Line Tools: lo usiamo solo se è davvero pronto.
has_python() {
  command -v python3 >/dev/null 2>&1 || return 1
  if [ "$(command -v python3)" = "/usr/bin/python3" ]; then
    xcode-select -p >/dev/null 2>&1 || return 1
  fi
  return 0
}

open_browser() {
  (sleep 1 && { open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"; }) &
}

echo "GuitAmp in esecuzione su $URL"
echo "Per fermarlo chiudi questa finestra (o premi Ctrl+C)."
echo

if command -v perl >/dev/null 2>&1; then
  # Perl è incluso in macOS: nessuna installazione necessaria.
  open_browser
  exec perl scripts/serve.pl "$PORT" .
elif has_python; then
  open_browser
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v npx >/dev/null 2>&1; then
  open_browser
  exec npx --yes http-server -a 127.0.0.1 -p "$PORT" -c-1 .
else
  echo "Non trovo né Perl, né Python, né Node.js per avviare il server locale."
  echo "Installa Node.js da https://nodejs.org e riprova."
  read -r -p "Premi Invio per chiudere"
fi
