#!/usr/bin/env bash
# Builds inside Ubuntu 22.04, so that the program runs there and on anything newer. The repository is at /src.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends ca-certificates curl build-essential cmake pkg-config \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev libasound2-dev
curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain "$RUST"
. "$HOME/.cargo/env"
cd /src/rust
CARGO_TARGET_DIR=/src/rust/target/jammy cargo build --release -p we1ssmusic
newest="$(objdump -T target/jammy/release/we1ssmusic | grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tail -1)"
echo "needs $newest"
[[ "$(printf '%s\nGLIBC_2.35\n' "$newest" | sort -V | tail -1)" == GLIBC_2.35 ]]
chown -R "$(stat -c %u:%g /src)" target/jammy
