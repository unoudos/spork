# Pruebas por target (ts / rs / kt)

`test_targets.ts` compila y ejecuta cada ejemplo de `../ejemplos` en cada target y compara lo que imprime.

```
bun test_targets.ts --ref ../src          # compara src2 contra src (lo que cambia al tocar el emisor)
bun test_targets.ts --update              # guarda la salida actual como referencia (tests/golden/*.txt)
bun test_targets.ts                       # compara contra lo guardado
```

Opciones: `--targets ts,rs,kt` · `--only <texto>` · `--shard 2/6` (una parte de las seis) · `--jobs N` · `--timeout S` · `--dir <carpeta>` · `--keep`.

- Un target se omite si falta su toolchain (`kotlinc` para kt, `cargo` para rs).
- Se omiten los ejemplos no deterministas (rand, tiempo, red, entrada, ventanas…). Para forzarlos, pon `#@test` en su cabecera.
- Si un ejemplo se cuelga se mata el proceso (y sus hijos) al pasar el timeout.
- Sale con código 1 si hay alguna diferencia.

# Análisis del código generado (`lint_generated.ts`)

Busca "fugas" (código emitido que el programa no usa) y comprueba que compila:

```
bun lint_generated.ts --targets ts,kt,rs [--only <texto>] [--shard 1/6] [--verbose]
```

- **ts**: bloques `__…` sin usar, marcas sueltas, sintaxis válida (omite apps visuales/wasm).
- **kt**: runtime (`SporkError`, `sporkAdd`…) sin usar; compila con `kotlinc` si está instalado.
- **rs**: elementos de `prelude.rs`/`runtime.rs` sin usar (avisos `dead_code`) y `cargo check`.

El Kotlin generado pasa por `shakeKt` (`deadcode.ts`), que elimina del .kt los bloques del runtime sin referencias.

## Recorte del runtime (`deadcode.ts`)

- **Kotlin**: `shakeKt` quita del `.kt` los bloques del runtime sin referencias.
- **Rust (nativo)**: `shakeRust` copia a `src/runtime.rs` y `src/prelude.rs` solo los ítems que usa `main.rs`, directa o indirectamente
  (un ítem se mantiene en cuanto su nombre aparece en otro ítem vivo; `use`, `mod` e `impl` de tipos vivos se conservan siempre).
  `SPORK_NO_SHAKE=1` desactiva el recorte (copia las librerías enteras). No afecta a los targets wasm.
- Para comprobar que el recorte no rompe nada: `bun lint_generated.ts --targets rs` con y sin `SPORK_NO_SHAKE=1` debe dar los mismos errores.
