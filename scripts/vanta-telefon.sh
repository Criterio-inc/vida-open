#!/bin/zsh
# Väntar tills iPhonen låses upp (högst en halvtimme), installerar det senaste bygget och startar det.
set -uo pipefail
cd "$(dirname "$0")/.."
TELEFON=${TELEFON:-$(cat docs/telefon-id.txt)}
APP=src-tauri/gen/apple/build/telefon/Build/Products/release-iphoneos/Vidvinge.app
for i in {1..180}; do
  if xcrun devicectl device info lockState --device "$TELEFON" 2>/dev/null | grep -q "passcodeRequired: false"; then
    if xcrun devicectl device install app --device "$TELEFON" $APP 2>&1 | tail -6 && [ ${pipestatus[1]} -eq 0 ]; then
      xcrun devicectl device process launch --device "$TELEFON" se.criteroconsulting.vida 2>&1 | tail -4
      exit 0
    fi
  fi
  sleep 10
done
echo "Telefonen låstes aldrig upp"; exit 1
