#!/usr/bin/env bash
# Archives the generated Xcode project, signs it with Apple's cloud certificate and sends it to TestFlight.
# Needs the secrets ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and the variable APPLE_TEAM.
set -euo pipefail
: "${ASC_KEY_P8:?set the App Store Connect secrets}" "${APPLE_TEAM:?set the variable APPLE_TEAM}"
work="$(mktemp -d)" && trap 'rm -rf "$work"' EXIT
(umask 077 && printf '%s\n' "$ASC_KEY_P8" > "$work/key.p8")
login=(-allowProvisioningUpdates -authenticationKeyPath "$work/key.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
run() { "$@" > "$work/log" 2>&1 || { grep -nE -A6 'error:|FAILED' "$work/log" | cut -c1-400 | tail -80; exit 1; }; }
run xcodebuild archive -workspace ios/We1ssMusic.xcworkspace -scheme We1ssMusic -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$work/app.xcarchive" DEVELOPMENT_TEAM="$APPLE_TEAM" CODE_SIGN_STYLE=Automatic "${login[@]}"
cat > "$work/export.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$APPLE_TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
run xcodebuild -exportArchive -archivePath "$work/app.xcarchive" -exportOptionsPlist "$work/export.plist" -exportPath "$work/export" "${login[@]}"
grep -E 'EXPORT SUCCEEDED|Upload succeeded' "$work/log"
