#!/bin/zsh
# Gör iPhone-ikonen ur spelets kvadratiska bild. Apple avvisar ikoner med
# genomskinlighet, så bilden går via jpeg. Rör inte Mac-ikonerna.
#   ./scripts/ikoner-ios.sh [bild]
set -euo pipefail
cd "$(dirname "$0")/.."
KALLA=${1:-public/brand/vida-ikon.webp}
SET=src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset
TMP=$(mktemp -d)
ffmpeg -loglevel error -y -i "$KALLA" -vf scale=1024:1024:flags=lanczos -pix_fmt rgb24 "$TMP/k.png"
for f in $SET/*.png; do
  B=$(sips -g pixelWidth "$f" | awk '/pixelWidth/{print $2}')
  ffmpeg -loglevel error -y -i "$TMP/k.png" -vf "scale=${B}:${B}:flags=lanczos" -pix_fmt rgb24 "$TMP/x.png" && cp "$TMP/x.png" "$f"
done
rm -rf "$TMP"
echo "iPhone-ikoner klara: $(ls $SET/*.png | wc -l | tr -d ' ')"
