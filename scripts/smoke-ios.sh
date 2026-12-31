#!/usr/bin/env bash
# Opens the built app in the simulator and looks whether it stays alive. After a crash it shows the report.
set -euo pipefail
bundle=com.we1bschatten.we1ssmusic
mkdir -p screen
app="$(ls -d build/Build/Products/Release-iphonesimulator/*.app)"
device="$(xcrun simctl list devices available -j | jq -r '[.devices[][] | select(.name | startswith("iPhone"))][-1].udid')"
xcrun simctl boot "$device" && xcrun simctl bootstatus "$device" -b > /dev/null
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$bundle"
sleep 25
xcrun simctl io "$device" screenshot screen/ios.png
if ! xcrun simctl spawn "$device" launchctl list | grep "$bundle"; then
  xcrun simctl spawn "$device" log show --last 3m --style compact --predicate 'process == "We1ssMusic"' > screen/ios.log 2> /dev/null || true
  grep -iE "error|exception|fatal|terminat|javascript" screen/ios.log | cut -c1-500 | tail -40
  report="$(ls -t ~/Library/Logs/DiagnosticReports/We1ssMusic*.ips 2> /dev/null | head -1 || true)"
  if [[ -n "$report" ]]; then
    cp "$report" screen/
    tail -n +2 "$report" | jq -r '.exception, .termination, .asi, (.lastExceptionBacktrace // [] | .[:14][] | .symbol // empty), "---", (.faultingThread as $t | .threads[$t].frames[:24][] | .symbol // empty)' | cut -c1-240
  fi
  exit 1
fi
