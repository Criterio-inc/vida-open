#!/bin/zsh
# Bygger Vidvinge och installerar på iPhonen via kabel eller wifi. Telefonen ska vara upplåst.
#   ./scripts/telefon.sh                 vanligt bygge
#   VITE_MATNING=1 ./scripts/telefon.sh  mätbygge, se src/debug-tools/matning.js
#   TELEFON=<id> ./scripts/telefon.sh    annan telefon (xcrun devicectl list devices)
#
# "tauri ios build" vägrar när Xcode saknar simulatorns iOS-version, fast den inte
# behövs för telefonen. Därför byggs Rustdelen med cargo och appen med xcodebuild.
set -euo pipefail
cd "$(dirname "$0")/.."
TELEFON=${TELEFON:-$(cat docs/telefon-id.txt)}
APPLE=src-tauri/gen/apple
UT=$APPLE/build/telefon
npm run build
(cd src-tauri && IPHONEOS_DEPLOYMENT_TARGET=16.0 cargo build --lib --release --target aarch64-apple-ios --features tauri/custom-protocol)
mkdir -p $APPLE/Externals/arm64/release
cp src-tauri/target/aarch64-apple-ios/release/libvida_lib.a $APPLE/Externals/arm64/release/libapp.a
(cd $APPLE && xcodegen generate --quiet)
xcodebuild -project $APPLE/vida.xcodeproj -scheme vida_iOS -configuration release \
  -destination "generic/platform=iOS" -derivedDataPath $UT \
  -allowProvisioningUpdates RUST_KLAR=1 -quiet build
APP=$UT/Build/Products/release-iphoneos/Vidvinge.app
[ -d $APP ] || { echo "Bygget misslyckades"; exit 1; }
echo "Byggd: $(du -sh $APP | cut -f1)"
[ "${1:-}" = "--bara-bygg" ] || xcrun devicectl device install app --device "$TELEFON" $APP
