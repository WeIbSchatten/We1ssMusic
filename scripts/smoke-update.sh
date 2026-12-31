#!/usr/bin/env bash
# Lets the built program update itself from a pretended release, on Linux and macOS.
# Usage: smoke-update.sh <program> <file of the new version> <its kind>
set -euo pipefail
program="$1"
export WE1SSMUSIC_DATA="${RUNNER_TEMP:-/tmp}/update-data" WE1SSMUSIC_TRACE=1 WE1SSMUSIC_UPDATES=http://127.0.0.1:8765/latest WE1SSMUSIC_UPDATE_NOW=1
rm -rf "$WE1SSMUSIC_DATA" && mkdir -p screen
node "$(dirname "$0")/fake-release.mjs" "$2" "$3" > screen/release.log & server=$!
trap 'kill $server; cat screen/release.log screen/update.log' EXIT
sleep 1
"$program" > screen/update.log 2>&1 & first=$!
for _ in $(seq 60); do kill -0 $first 2> /dev/null || break; sleep 1; done
if kill -0 $first 2> /dev/null; then echo "the old version did not close"; exit 1; fi
second=
for _ in $(seq 30); do second="$(pgrep -f "^$program" | head -1 || true)"; [[ -n "$second" ]] && break; sleep 1; done
[[ -n "$second" && "$second" != "$first" ]] || { echo "the new version did not open"; exit 1; }
sleep 5; kill -0 "$second"
echo "updated: process $first gave way to $second"
kill "$second"
