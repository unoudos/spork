# SSTV Micro — versión WASM

Dos ficheros:

- `sstv-wasm.spk` (`#@wasm`): el demodulador FM (`fm_push`, el bucle por muestra) en Rust.
- `sstv.spk`: la app (gui) con el resto del decodificador en JavaScript (`ts { }`); carga el módulo con `import "wasm=sstv"`.

    spork run sstv-wasm.spk     # genera assets/sstv.wasm + assets/sstv.wasm.json (requiere cargo + wasm32-unknown-unknown)
    spork run sstv.spk          # abre la app (no necesita cargo; solo assets/)
    spork pack sstv.spk         # .wsk con assets/ dentro

`rustup target add wasm32-unknown-unknown` una sola vez. Solo hay que regenerar el .wasm si cambias `sstv-wasm.spk`.

La página muestra en el registro `demodulador FM: wasm` (o `JS` si el wasm no cargó; el resultado es el mismo).

Obsoletos (formato antiguo, se pueden borrar): `sstv_wasmc.spk`, `sstv_wasmc.wasm(.js/.json)`, `wasmc_out/`, `assets/sstv_wasmc.*`, `sstv.html`.
