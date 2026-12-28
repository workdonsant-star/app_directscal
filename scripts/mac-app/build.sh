#!/bin/zsh
# Gera "CloudScal Local.app" em ~/Applications apontando para este repositório.
set -euo pipefail

HERE="${0:A:h}"
REPO="${HERE:h:h}"
DEST_DIR="${CLOUDSCAL_APP_DIR:-$HOME/Applications}"
APP="$DEST_DIR/CloudScal Local.app"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$DEST_DIR"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

swiftc -O -o "$APP/Contents/MacOS/CloudScalLocal" "$HERE/CloudScalLocal.swift" \
  -framework Cocoa -framework WebKit

# Ícone da marca já na grade do macOS (scripts/mac-app/AppIcon.png, 1024px).
ICONSET="$WORK/AppIcon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z $size $size "$HERE/AppIcon.png" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) "$HERE/AppIcon.png" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>CloudScal Local</string>
  <key>CFBundleDisplayName</key><string>CloudScal Local</string>
  <key>CFBundleIdentifier</key><string>com.directscal.cloudscal.local</string>
  <key>CFBundleExecutable</key><string>CloudScalLocal</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>CloudScalRepoPath</key><string>$REPO</string>
</dict>
</plist>
PLIST

codesign --force --deep --sign - "$APP" >/dev/null
echo "Pronto: $APP"
