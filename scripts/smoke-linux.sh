#!/usr/bin/env bash
# Opens the built program on a virtual screen and looks whether its first screen is really drawn. Usage: smoke-linux.sh <program>
set -euo pipefail
export WE1SSMUSIC_DATA="${RUNNER_TEMP:-/tmp}/data" WE1SSMUSIC_TRACE=1 RUST_BACKTRACE=1 DISPLAY=:99
mkdir -p screen
Xvfb :99 -screen 0 1280x820x24 &
sleep 2
dbus-run-session -- "$1" > screen/linux.log 2>&1 &
for _ in $(seq 40); do grep -qE 'drawn ([5-9]|[1-9][0-9])' screen/linux.log && break; sleep 1; done
sleep 2
import -window root screen/linux.png
cat screen/linux.log
colours="$(identify -format %k screen/linux.png)"
echo "colours on the screen: $colours"
# An open but empty window has two or three colours; the sign-in screen has hundreds.
grep -qE 'drawn ([5-9]|[1-9][0-9])' screen/linux.log && [[ "$colours" -ge 50 ]]
