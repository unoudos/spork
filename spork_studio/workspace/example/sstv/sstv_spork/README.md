# SSTV en Spork puro (sin `ts{}`, sin JS, sin wasm)

- `dsp.spk` — todo el DSP en Spork: modos, demodulador FM, decodificador (VIS, cadencia de sync, modo elegido a mano), codificador, FFT.
- `sstv.htx` — la página: `html { … }` + DOM y eventos en Spork (micro, probar sin micro, emitir, espectrograma, guardar PNG, galería).
- `test/` — compara `dsp.spk` con el DSP de `../sstv_js` fila a fila (ver `test/README.md`).

Abrir: `spork run sstv.htx` (o spkui).

## Resultado de la comparación
Píxeles idénticos al TypeScript en todos los casos de `test/` (Robot 36, Martin M2, Scottie S2, PD 50; limpio, con ruido, sin VIS, 44,1 kHz, señal floja).
`dsp.spk` tiene 510 líneas (el DSP en TS, 536) y decodifica a la misma velocidad que el TS (~140 ms por pasada de Robot 36, unas 270× tiempo real).

## Cambios que hicieron falta en el compilador (src-web/core)
Para llegar a la paridad hubo que arreglar Spork, no escribir el DSP de otra manera:
- **Rendimiento** (`emitter_js.ts`, modo script/`.htx`): variables y funciones de módulo van dentro de la IIFE en vez de `var` globales (7–75× más rápido en bucles numéricos). Las funciones/variables que el HTML o JS crudo de la página menciona se exponen en `window`.
- **`global a, b`** estaba parseado pero no hacía nada en JS: ahora declara las variables a nivel de módulo (así no hay que declararlas y reiniciarlas dos veces).
- **`a, b = b, a`** y **`a[i], a[j] = a[j], a[i]`** (también con propiedades; lista a la derecha sin corchetes), **`x += 1 while c`** / **`until`** (antes se descartaba el `while` en silencio) **`for i in a..b step n`** (antes compilaba a basura), **literales de regex** `/…/g`, **`obj.clear()`** (Map, Set, Pixi Graphics, array: ya no limpia la consola) y **`while (a .& b) != 0 {`** (el paréntesis inicial se tomaba como toda la condición).

## Lo que hay que saber de Spork al escribir DSP
- `ts` es palabra reservada; `push`, `clear`, `log` chocan con builtins. `&` es concatenación: bits con `.&  .|  .^`.
- `a...b` es exclusivo y **si a > b cuenta hacia atrás** (`for i in 1...n` con n = 0 itera una vez).
- Mayúscula inicial en una llamada = `new` (`Float32Array(n)`, `ImageData(...)`).
