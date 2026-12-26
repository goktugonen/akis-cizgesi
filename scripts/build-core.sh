#!/bin/sh
# Rust çekirdeğini WebAssembly'ye derler: src/engine/cekirdek.wasm
set -e
cd "$(dirname "$0")/../cekirdek"
RUSTFLAGS="-C target-feature=+simd128,+bulk-memory --remap-path-prefix=$HOME=/ev" cargo build --release --locked --lib --target wasm32-unknown-unknown --target-dir target/w
cp target/w/wasm32-unknown-unknown/release/akis_cekirdek.wasm ../src/engine/cekirdek.wasm
