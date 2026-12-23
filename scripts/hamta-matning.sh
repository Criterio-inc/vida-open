#!/bin/zsh
# Hämtar mätbyggets logg (src/debug-tools/matning.js) från iPhonen och skriver ut den.
set -euo pipefail
TELEFON=${TELEFON:-$(cat "$(dirname "$0")/../docs/telefon-id.txt")}
UT=$(mktemp -d)
xcrun devicectl device copy from --device "$TELEFON" --domain-type appDataContainer \
  --domain-identifier se.criteroconsulting.vida --source Library/WebKit --destination "$UT/WebKit" > /dev/null
find "$UT" -name "localstorage.sqlite3" | while read -r f; do
  sqlite3 "$f" "select hex(value) from ItemTable where key='vida.matning'" | python3 -c "
import sys, json
h = sys.stdin.read().strip()
if h:
    for r in json.loads(bytes.fromhex(h).decode('utf-16-le')): print(json.dumps(r, ensure_ascii=False))"
done
