#!/usr/bin/env bash
# Builds dist/we1ssmusic-<version>-macos-universal.dmg for Intel and Apple processors. APPLE_IDENTITY names a paid
# signing identity; without it the signature is ad-hoc and macOS asks before the first start. With the ASC_* secrets
# too, Apple checks the result and it opens without questions.
set -euo pipefail
version="$1"
cd "$(dirname "$0")/.."
work="$PWD/rust/target/macos"
app="$work/image/We1ssMusic.app"
rm -rf "$work" && mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" dist
export MACOSX_DEPLOYMENT_TARGET=12.0
rustup target add aarch64-apple-darwin x86_64-apple-darwin
for target in aarch64-apple-darwin x86_64-apple-darwin; do
  (cd rust && cargo build --release -p we1ssmusic --target "$target")
done
lipo -create -output "$app/Contents/MacOS/we1ssmusic" rust/target/{aarch64,x86_64}-apple-darwin/release/we1ssmusic
icons="$work/icon.iconset" && mkdir -p "$icons"
for size in 16 32 128 256 512; do
  sips -z $size $size assets/icon.png --out "$icons/icon_${size}x${size}.png" > /dev/null
  sips -z $((size * 2)) $((size * 2)) assets/icon.png --out "$icons/icon_${size}x${size}@2x.png" > /dev/null
done
iconutil -c icns "$icons" -o "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>We1ssMusic</string>
  <key>CFBundleDisplayName</key><string>We1ssMusic</string>
  <key>CFBundleIdentifier</key><string>com.we1bschatten.we1ssmusic</string>
  <key>CFBundleExecutable</key><string>we1ssmusic</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>CFBundleLocalizations</key><array><string>ru</string><string>en</string></array>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -lint "$app/Contents/Info.plist"
sign=(codesign --force --sign "${APPLE_IDENTITY:--}")
[[ -z "${APPLE_IDENTITY:-}" ]] || sign+=(--options runtime --timestamp)
"${sign[@]}" "$app"
codesign --verify --deep --strict "$app"
notarize() {
  (umask 077 && printf '%s\n' "$ASC_KEY_P8" > "$work/key.p8")
  xcrun notarytool submit "$1" --key "$work/key.p8" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" --wait --timeout 90m
  rm -f "$work/key.p8"
}
ln -s /Applications "$work/image/Applications"
dmg="dist/we1ssmusic-$version-macos-universal.dmg"
if [[ -n "${APPLE_IDENTITY:-}" && -n "${ASC_KEY_P8:-}" ]]; then
  ditto -c -k --keepParent "$app" "$work/app.zip" && notarize "$work/app.zip" && xcrun stapler staple "$app"
fi
hdiutil create -volname We1ssMusic -srcfolder "$work/image" -ov -format UDZO "$dmg"
if [[ -n "${APPLE_IDENTITY:-}" && -n "${ASC_KEY_P8:-}" ]]; then
  codesign --sign "$APPLE_IDENTITY" --timestamp "$dmg" && notarize "$dmg" && xcrun stapler staple "$dmg"
fi
ls -l "$dmg"
