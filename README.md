# Spork

> **Beta 0.2.0-beta.1** — en desarrollo activo: puede haber fallos y cambios. Cualquier comentario o error, en los *issues* del repositorio.

Compilador multi-target de Spork (`src/`) y su CLI en Rust (`run/`, produce `spork` y `sporkw`).
`spkui` (la ventana/WebView) vive en su propio repo: https://github.com/unoudos/spkui — y la versión Android en https://github.com/unoudos/spkui-android

## Compilar (Windows, Linux y macOS)

Necesitas [Bun](https://bun.sh) y [Rust](https://rustup.rs).

```
cd src
bun install
bun run build:core      # compilador sin Bun (dist/core/sporkc.core.js)
bun run build:cli       # genera ../run/src/sporkc.js, que el binario incrusta
cd ../run
cargo build --release   # target/release/spork (y sporkw en Windows)
```

Atajos: `src/crea.cmd` · `src/crea.sh` (CLI) y `src/crea-core.cmd` · `src/crea-core.sh` (core + spkui + Android + copia a `SPORK_HOME`).

Más detalle del compilador en `src/README.md`.
