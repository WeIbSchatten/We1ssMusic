#!/usr/bin/env bash
# Builds the generated Xcode project without a signature and shows only what matters of the log. Usage: xcode.sh <sdk> <log>
set -euo pipefail
platform="iOS$([[ $1 == iphonesimulator ]] && echo ' Simulator' || true)"
xcodebuild -workspace ios/We1ssMusic.xcworkspace -scheme We1ssMusic -configuration Release -sdk "$1" \
  -destination "generic/platform=$platform" -derivedDataPath build $([[ $1 == iphonesimulator ]] && echo ARCHS=arm64 || true) \
  CODE_SIGNING_ALLOWED=NO > "$2" 2>&1 \
  || { grep -nE -A6 ': (fatal )?error: |^(ld|error|fatal error): |Undefined symbols|commands failed|BUILD FAILED' "$2" | cut -c1-300 | tail -100; exit 1; }
