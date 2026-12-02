#!/usr/bin/env bash
# Equivalente a crea-core.cmd (Linux y macOS): compila el core sin Bun (sporkc.core.js) y lo reparte
# a run, spkui-android, plantilla y $SPORK_HOME; recompila spkui y run y, si hay Android SDK, la APK.
# SPORK_HOME = carpeta de instalación (por defecto ~/.spork/bin). Opciones:  ./crea-core.sh noandroid
set -euo pipefail
cd "$(dirname "$0")"
S="$PWD/dist/core"
R="$(cd .. && pwd)"
H="${SPORK_HOME:-$HOME/.spork/bin}"
case "$(uname -s)" in Darwin) LIB=libspkui.dylib ;; *) LIB=libspkui.so ;; esac

cp_() {   # cp_ origen carpeta  (omite si la carpeta destino no existe; admite comodines)
  local dest="${@: -1}"; local srcs=("${@:1:$#-1}")
  [ -d "$dest" ] || { echo "  omitido, no existe: $dest"; return 0; }
  for f in "${srcs[@]}"; do [ -e "$f" ] && cp -f "$f" "$dest/" && echo "  $(basename "$f")  ->  $dest"; done
  return 0
}

echo "=== build-core ==="
bun scripts/build-core.mjs

echo; echo "=== copiando ==="
cp_ "$S/sporkc.core.js" "$R/run/src/web"                                     # run lo incrusta con include_str!
cp_ "$S/sporkc.core.js" "$S/sporkc.js" "$R/spkui-android/app/src/main/assets/spork"
cp_ "$S"/libs/*.spk "$R/spkui-android/app/src/main/assets/spork/libs"
cp_ "$S/sporkc.js" "$R/plantilla/assets"
cp_ "$S/sporkc.js" "$H/libs/assets"

echo; echo "=== spkui (cargo build --release) ==="
( cd "$R/spkui" && cargo build --release )

echo; echo "=== run (cargo build --release) ==="
( cd "$R/run" && cargo build --release )

echo; echo "=== copiando a $H ==="
mkdir -p "$H"
cp_ "$R/spkui/target/release/$LIB" "$R/run/target/release/spork" "$H"
rm -f "$H/spkui"   # ya no existe como ejecutable

if [ "${1:-}" != "noandroid" ] && [ -x "$R/spkui-android/gradlew" ] && { [ -n "${ANDROID_HOME:-}" ] || [ -n "${ANDROID_SDK_ROOT:-}" ] || [ -f "$R/spkui-android/local.properties" ]; }; then
  echo; echo "=== spkui Android (gradlew assembleDebug) ==="
  ( cd "$R/spkui-android" && ./gradlew assembleDebug )
  echo "Listo. APK: $R/spkui-android/app/build/outputs/apk/debug"
else
  echo; echo "(spkui Android omitido: sin gradlew/SDK o con 'noandroid'; ./instala.sh android en spkui lo prepara)"
fi
