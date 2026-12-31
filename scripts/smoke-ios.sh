#!/usr/bin/env bash
# Opens the built app in the simulator and looks whether it stays alive. After a crash it shows why.
set -euo pipefail
bundle=com.we1bschatten.we1ssmusic
mkdir -p screen
app="$(ls -d build/Build/Products/Release-iphonesimulator/*.app)"
device="$(xcrun simctl list devices available -j | jq -r '[.devices[][] | select(.name | startswith("iPhone"))][-1].udid')"
xcrun simctl boot "$device" && xcrun simctl bootstatus "$device" -b > /dev/null
xcrun simctl install "$device" "$app"
# With the console attached the words of the system's loader are seen too: they come before the app's own code.
xcrun simctl launch --console-pty "$device" "$bundle" > screen/ios-console.log 2>&1 &
# These machines are slow: the first start took more than a minute. The app's own code writes a line when it runs.
for _ in $(seq 60); do grep -q "evaluateJavaScript" screen/ios-console.log && break; sleep 4; done
sleep 25
xcrun simctl io "$device" screenshot screen/ios.png
# A program of the simulator is an ordinary process of the Mac.
if grep -q "evaluateJavaScript" screen/ios-console.log && pgrep -x We1ssMusic; then echo "it runs"; exit 0; fi
echo "--- console"
tail -60 screen/ios-console.log | cut -c1-600
echo "--- crash report"
for _ in $(seq 12); do
  report="$(find ~/Library/Logs/DiagnosticReports "$HOME/Library/Developer/CoreSimulator/Devices/$device/data/Library/Logs" -name '*We1ssMusic*.ips' 2> /dev/null | head -1 || true)"
  [[ -z "$report" ]] || break
  sleep 5
done
if [[ -n "$report" ]]; then
  cp "$report" screen/
  tail -n +2 "$report" | jq -r '.exception, .termination, .asi, (.lastExceptionBacktrace // [] | .[:16][] | .symbol // empty), "---", (.faultingThread as $t | .threads[$t].frames[:24][] | .symbol // empty)' | cut -c1-300
fi
echo "--- system log"
xcrun simctl spawn "$device" log show --last 4m --style compact --predicate 'eventMessage CONTAINS "We1ssMusic" OR eventMessage CONTAINS "we1ssmusic"' 2> /dev/null | grep -iE "crash|exit|terminat|dyld|fault|denied|error" | cut -c1-400 | tail -25
exit 1
