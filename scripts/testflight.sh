#!/bin/zsh
# Bygger Vidvinge för App Store. Laddar bara upp när --ladda-upp står med, och det
# kräver Pärs ja varje gång. Byggnumret (CFBundleVersion i
# src-tauri/gen/apple/project.yml) höjs före varje uppladdning.
#   ./scripts/testflight.sh              bygg och exportera .ipa lokalt
#   ./scripts/testflight.sh --ladda-upp  bygg och ladda upp till TestFlight
#
# Samma väg som telefon.sh: cargo och xcodebuild, eftersom "tauri ios build"
# vägrar när Xcode saknar simulatorns iOS-version.
set -euo pipefail
cd "$(dirname "$0")/.."
APPLE=src-tauri/gen/apple
UT=$APPLE/build/testflight
ARKIV=$UT/Vidvinge.xcarchive
[ -z "${VITE_MATNING:-}" ] || { echo "Mätbygget får inte till TestFlight"; exit 1; }
rm -rf $UT && mkdir -p $UT
npm test | grep -E "^ℹ (pass|fail)"
npm run build
(cd src-tauri && IPHONEOS_DEPLOYMENT_TARGET=16.0 cargo build --lib --release --target aarch64-apple-ios --features tauri/custom-protocol)
mkdir -p $APPLE/Externals/arm64/release
cp src-tauri/target/aarch64-apple-ios/release/libvida_lib.a $APPLE/Externals/arm64/release/libapp.a
(cd $APPLE && xcodegen generate --quiet)
xcodebuild -project $APPLE/vida.xcodeproj -scheme vida_iOS -configuration release \
  -destination "generic/platform=iOS" -archivePath $ARKIV \
  -allowProvisioningUpdates RUST_KLAR=1 -quiet archive
I=$ARKIV/Products/Applications/Vidvinge.app/Info.plist
echo "Arkiv: $(plutil -extract CFBundleShortVersionString raw $I) ($(plutil -extract CFBundleVersion raw $I))"
MAL=export; [ "${1:-}" = "--ladda-upp" ] && MAL=upload
cat > $UT/export.plist <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$MAL</string>
  <key>teamID</key><string>WL6ZD4WW5B</string>
  <key>signingStyle</key><string>automatic</string>
</dict></plist>
PL
xcodebuild -exportArchive -archivePath $ARKIV -exportOptionsPlist $UT/export.plist -exportPath $UT/ut -allowProvisioningUpdates
[ $MAL = upload ] && echo "Uppladdat. Syns i App Store Connect efter några minuter." || ls -la $UT/ut/*.ipa
