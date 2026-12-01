#!/usr/bin/env bash
# Equivalente a crea.cmd (Linux y macOS): sporkc.js -> run/src, cargo build de spork y copia a $SPORK_HOME.
# SPORK_HOME = carpeta de instalación (por defecto ~/.spork/bin; en Windows es C:\spork).
set -euo pipefail
cd "$(dirname "$0")"
R="$(cd .. && pwd)"                       # raíz del proyecto (donde están src, run, spkui...)
D="$R/run"
H="${SPORK_HOME:-$HOME/.spork/bin}"

bun build spork.ts --outfile sporkc.js --target=bun --minify
cp -f sporkc.js "$D/src/"
echo "sporkc.js copiado a $D/src"

cd "$D"
cargo build --release
mkdir -p "$H"
for b in spork sporkw; do
  [ -f "target/release/$b" ] && cp -f "target/release/$b" "$H/" && echo "$b copiado a $H"
done
