#!/bin/zsh
# Mätflygning på iPhonen utan att någon rör den. Telefonen ska vara upplåst.
#   ./scripts/mat-telefon.sh auto 62      flyger längs floden, en rad var femte sekund
#   ./scripts/mat-telefon.sh matris 125   vad kostar varje del av bilden?
set -euo pipefail
cd "$(dirname "$0")/.."
TELEFON=${TELEFON:-$(cat docs/telefon-id.txt)}
VITE_MATNING=$1 ./scripts/telefon.sh > /dev/null 2>&1 || { echo "Bygget eller installationen misslyckades. Är telefonen upplåst?"; exit 1; }
xcrun devicectl device process launch --terminate-existing --device "$TELEFON" se.criteroconsulting.vida > /dev/null
sleep "$2"
./scripts/hamta-matning.sh
