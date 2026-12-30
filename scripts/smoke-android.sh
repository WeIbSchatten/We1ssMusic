#!/usr/bin/env bash
# Installs the built app on a running emulator, opens it and looks whether it stays alive.
set -euo pipefail
package=com.we1bschatten.we1ssmusic
mkdir -p screen
adb install -r dist/*.apk
adb logcat -c
adb shell am start -W -n "$package/.MainActivity"
sleep 25
adb exec-out screencap -p > screen/android.png
adb logcat -d > screen/android.log
if ! adb shell pidof "$package" || grep -E "FATAL EXCEPTION|ReactNativeJS: .*(Error|Exception)" screen/android.log; then
  grep -E "AndroidRuntime|ReactNativeJS" screen/android.log | tail -40
  exit 1
fi
