#!/bin/bash
# Builds "Desk Pet.app" from this folder and installs it in /Applications.
# shortcut: signed for this Mac only, get an Apple Developer ID to share it with other people.
set -euo pipefail
cd "$(dirname "$0")/.."

DEST="/Applications/Desk Pet.app"
if pgrep -f "$DEST/Contents/MacOS/" >/dev/null; then
  echo "Desk Pet is running. Quit it from the paw menu, then try again." >&2
  exit 1
fi

# "Open pets folder" in the app opens its own copy, so save newer pictures from there first.
OLD_PETS="$DEST/Contents/Resources/app/pets/"
if [ -d "$OLD_PETS" ]; then rsync -a --update "$OLD_PETS" pets/; fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
APP="$TMP/Desk Pet.app"
RES="$APP/Contents/Resources"
PLIST="$APP/Contents/Info.plist"

ditto node_modules/electron/dist/Electron.app "$APP"
mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/Desk Pet"
rm "$RES/default_app.asar" "$RES/electron.icns"
mkdir "$RES/app"
rsync -a main.js preload.js panel-preload.js package.json lib bin renderer assets pets "$RES/app/"

ICONS="$TMP/icon.iconset"
mkdir "$ICONS"
for s in 16 32 128 256 512; do
  sips -z $s $s pets/bunny-girl/bunny-girl.png --out "$ICONS/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) pets/bunny-girl/bunny-girl.png --out "$ICONS/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONS" -o "$RES/icon.icns"

VERSION="$(plutil -extract version raw package.json)"
plutil -replace CFBundleName -string "Desk Pet" "$PLIST"
plutil -replace CFBundleDisplayName -string "Desk Pet" "$PLIST"
plutil -replace CFBundleExecutable -string "Desk Pet" "$PLIST"
plutil -replace CFBundleIdentifier -string "local.desk-pet" "$PLIST"
plutil -replace CFBundleIconFile -string "icon.icns" "$PLIST"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$PLIST"
plutil -replace CFBundleVersion -string "$VERSION" "$PLIST"
plutil -replace LSUIElement -bool true "$PLIST" # menu bar only, no Dock icon
plutil -remove ElectronAsarIntegrity "$PLIST"

codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"

rm -rf "$DEST"
ditto "$APP" "$DEST"
echo "Installed $DEST"
