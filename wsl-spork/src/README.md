# Spork

Núcleo (7 ficheros) + tus módulos de target y soporte:

| fichero | qué es |
|---|---|
| `spork.ts` | CLI: `bun spork.ts run archivo.spk` (+ cabeceras `#@kt` `#@rs` `#@wasi`) |
| `lexer.ts` | tokens |
| `parser.ts` | AST |
| `node.ts` | tipos del AST (solo tipos; no se carga al ejecutar) |
| `emitter_web.ts` | apps visuales (`app`/`page`/`component`) → HTML autónomo + PWA + backend `bun{}`/`python{}` |
| `emitter_js.ts` | AST → JS para Bun, con el puente `python{}` (uv) incluido |
| `prelude_js.ts` | las funciones del prelude en JS + sobrescrituras de Bun (`JS_MAPPING`) |
| `spork.js`, `spork.css` | runtime y CSS **oficiales** (tuyos, sin tocar); `emitter_web.ts` los incrusta en el HTML |
| `diagnostics.ts`, `sourcemap.ts` | errores en español; `spork run` los usa con el mapa de líneas JS→.spk de `emitter_js` |
| `spork_kt.ts`, `emitter_kt.ts`, `emitter_kt_shared.ts`, `emitter_gui_kt.ts`, `kt_plugins.ts` | target `#@kt` |
| `spork_rs.ts`, `emitter_rs.ts`, `spork_wasi.ts` | targets `#@rs` y `#@wasi` |
| `rust_libs.ts` + `libs/rust/runtime.rs`, `prelude.rs` | los `.rs` se importan como texto (también dentro de un `bun build --compile`) y se copian a `rust_out/src/` solo cuando el target es Rust/WASI; una carpeta `libs/rust/` junto al `.spk` tiene prioridad |
| `worker.ts` | cabecera `#@worker`: un `.htx`/`.spk` que se compila a un Web Worker (`assets/<nombre>.worker.js`, archivo real). Ver «Workers» abajo. Ejemplo: `examples/pi_worker.htx` + `examples/pi_demo.spk` |
| `import_spec.ts` | `import "cdn=…"` / `import "js=…"`: librerías JS externas en páginas y workers (ver sección «Librerías JavaScript») |
| `spork_zero.ts` + `libs/assets/pixi.min.js` | `import "pixi"`: juegos/gráficos con la API de PixiJS 8 tal cual (todo `PIXI.*` es global; `Application()` sale como `new Application()`). Pixi va incrustado en el HTML; los assets son archivos reales junto al .spk. Funciona con `spork run`, `spork web`, vspk y `#@rs`. Ejemplo: `examples/pixi_demo.spk` |
| `sketch.ts` + `libs/q5.spk`, `libs/three.spk`, `libs/p5sound.spk` | sketches de navegador sin `app`/`page`: `import "q5"` (setup/draw al estilo p5), `import "three"` (setup/draw(delta), scene/camera/renderer globales), `import "p5sound"` (sound_load/sound_play/beep/mic_*). Independiente de Pixi. q5 y three cargan su JS desde jsdelivr (necesitan conexión). Ejemplos: `examples/q5_demo.spk`, `three_demo.spk` |
| `formatter.ts` | formateador (aún sin comando en el CLI) |

`test.ts` (aparte): `bun test.ts carpeta` emite, ejecuta y compara con `# EXPECT:`. Resultado: 88/88 emitidos, 44/47 con EXPECT.
Los 3 restantes son del oráculo: range_ops_2 (usa `..` donde el EXPECT espera `...`), matrices_complejos (0.927295 vs ~0.9273), math_prelude (EXPECT desfasado).

## Spork visual (web y PWA)
`spork run web app.spk` (también `spork web` y `spork watch`) genera `app.html` junto al fuente y lo sirve en el primer puerto libre desde 3001 con live-reload al guardar el `.spk`; imprime `Servidor en http://localhost:PUERTO` y no abre nada salvo con `--open` (`--port=N` fija el puerto). `spork run app.spk` / `spork run gui app.spk` abre una ventana de Chrome; `--vspk` fuerza `vspk.exe`.
`spork run app.spk` con un bloque `app`/`page`: abre la ventana con `vspk.exe` (junto al ejecutable o en el PATH); si no está, Chrome en modo `--app`; si tampoco, el navegador.
Con la cabecera `#@pwa` genera `app_pwa/` (index.html, manifest.json, sw.js, icon.png), la sirve en localhost y la abre (instalable desde el navegador).
- Estado: `state { n = 0 }`; en handlers `n = n + 1` repinta (arrays/objetos también: `items.push(x)`). Hijos de texto: `p { "hola #{nombre}" }`.
- La UI sale como `data-spork-*` + clases `sz-*` y se ejecuta con tu `spork.js`/`spork.css` incrustados (offline, sin CDN). Las expresiones se pasan al intérprete de spork.js; los handlers se compilan con `emitter_js` a funciones `__hN(...)` que repintan al terminar. Sin `index` en `for` (spork.js no lo tiene).
- Backend: `bun { export function f(a) {...} }` y `python { def g(x): ... }` → se llaman con `await $backend.f(1)`; generan `app.backend.ts` junto al fuente (servidor WebSocket solo en 127.0.0.1 y solo desde localhost).
- Para vspk: `spork --print-html app.spk` (HTML por stdout, puerto WS provisional 59999) y `spork --run-ws app.spk` (sidecar; imprime `WS_PORT=n`, o `WS_PORT=0` sin backend).
- Ejemplo: `examples/demo_web.spk`.

`spork run` deja `archivo.ts` junto al fuente. Cabeceras: `#@worker` → ./worker, `#@kt` → ./spork_kt, `#@rs` → ./spork_rs, `#@wasi` → ./spork_wasi (módulos tuyos, no incluidos).

## Pendiente (ficheros que faltan)
- `emitter_core.ts`: en `emitter_rs`/`emitter_kt` hay stubs mínimos (`resolveRawCode` lee `n.code`, que `spork.ts` rellena al cargar los `use:`); `collectAssignedStateVars` y los puentes `bun{}`/`rust{}` de `#@kt` quedan sin soporte.
- `emitter_gui_rs.ts` (GUI Rust, `findCargo`/`findRustLibs` → versión mínima en `spork_rs.ts`), `spork_zero`/`emitter_zero`, `emitter_compose.ts` (`#@kt jetpack`), `prelude.ts` (`checkAst` de diagnostics): quitados.

## Librerías JavaScript: `import "cdn=…"` e `import "js=…"` (`import_spec.ts`)

Valen en páginas (`app`/`page`) y en workers (`#@worker`).

```
import "cdn=ml-random-forest@2.1.0/+esm"      # paquete npm → https://cdn.jsdelivr.net/npm/…  (nombre@versión[/archivo])
import "cdn=https://sitio/lib.min.js"         # URL completa (cualquier CDN)
import "js=sstv_dsp.js"                       # archivo local: assets/sstv_dsp.js
```

| Forma | En la página | En un worker |
|---|---|---|
| `import "cdn=…"` / `import "js=…"` (script clásico, deja su global) | `<script src>` en el `<head>`: se carga antes que el programa y que los `ts{}` | `importScripts(…)` (`js=` es relativo a `assets/`, donde vive el worker) |
| `import * as rf from "cdn=…"`, `import { a, b } from "cdn=…"`, `import "cdn=…" as rf` (módulo ES) | `await import(…)` al principio del programa; deja `rf` (o `a`, `b`) como global | igual |

- **Sin versión** (`cdn=pkg`) se avisa: un CDN sin versión fijada rompe la app el día que la librería cambie. `js=` avisa si falta `assets/<archivo>`.
- **Muchos paquetes de npm son solo CommonJS** (`ml-random-forest`, `ml`…): como `<script>` suelto no funcionan (usan `require`). Con el sufijo `/+esm` de jsDelivr se sirven como módulo ES: `import * as rf from "cdn=ml-random-forest@2.1.0/+esm"`. Si lo importas sin nombre, avisa.
- Con módulos ES, un clic muy temprano puede llegar antes de que termine la carga: el programa espera cada `import`, pero los manejadores de la página ya están enlazados.
- Las formas antiguas siguen valiendo: `import "https://…"` ≡ `cdn=URL`, `import "x.js"` ≡ `js=x.js`.
- Solo páginas y workers: en un script de Bun, `cdn=`/`js=` se ignoran con aviso. En `#@kt` (Android) `cdn=` necesita red, y `js=` depende de que `assets/` se empaquete (sin comprobar).

## Workers (`#@worker`)
Un fuente con la cabecera `#@worker` no se ejecuta en Bun ni abre ventana: se compila a un **Web Worker clásico** (`assets/<nombre>.worker.js` junto al fuente, sin Blob ni base64).
```
#@worker                              # calc.htx
on_message(fn(m) { send(m * 2) })     # send(x) y on_message(fn) hablan con la página; print() sale por la consola de la página
```
Desde una app visual (`import "web"`), con ruta **literal** (el compilador la busca y genera el worker al compilar la app, en `run`, `web`, `--print-html` y vspk):
```
val w = worker("calc.htx")            # → new Worker("assets/calc.worker.js")
w.on_message(fn(r) { print r })       # recibe lo que el worker manda con send()
w.send(21)                            # postMessage (clon estructurado: números, texto, arrays, objetos, bigint…)
w.close()                             # terminate()
```
- Los nombres van con paréntesis (`send(x)`, no `send x`). `cores()` devuelve `navigator.hardwareConcurrency`.
- Lo que llega antes de `on_message` se guarda en una cola (no se pierde si el programa hace `await` antes de registrarlo).
- `import "https://…"` dentro de un worker → `importScripts(...)` al principio (síncrono). Úsalo con `js { }` (p. ej. `js { new ML.RandomForestClassifier() }`).
- Error de compilación en un worker: `input()`, `download()`, `html{}`, y `document`/`window`/`localStorage` dentro de `js{}`.
- `spork run calc.htx` (con `#@worker`): compila y lo prueba en consola con un `Worker` de Bun; cada línea de stdin es un mensaje (si es JSON se manda ya convertido), `send()` se ve como `◂ valor`, y termina solo cuando el worker queda ocioso (`--timeout=ms` opcional). Ahí no existe `importScripts`.
- vspk sirve la página por `http://127.0.0.1` con su servidor de assets, así que `assets/x.worker.js` carga bien; en `file://` Chrome no deja crear workers.
- `import "x.js"` en un worker también es `importScripts`, relativo al worker (o sea a `assets/`).
- SSTV: `examples/sstv_worker.htx` (decodificador + espectrograma en el worker) y `examples/sstv_w.spk` (tu `sstv.spk` hablando con él). El DSP de `sstv.spk` (bloque `DSP-START/END`) se extrae a `examples/assets/sstv_dsp.js` con `bun examples/extract_dsp.ts examples/sstv.spk examples/assets/sstv_dsp.js`; la página y el worker lo cargan los dos.
- `worker("x.wasm")` (desde la página): un worker genérico (`assets/spork.wasm.worker.js`, lo escribe el compilador) carga `x.wasm` y `x.wasm.json` (los dos los genera `spork run x.spk` con `#@rs` en la cabecera, junto al `.spk`) y se llama con `await w.call("suma", 2, 3)` (promesa). i64/u64 ↔ Number, `str` → string, `float_array` → Float64Array. Misma convención que el `x.wasm.js` de wasmc{}; solo valen las funciones exportadas con todos los tipos anotados. Limitación de wasmc{}: los arrays y strings solo salen del wasm, no entran como parámetro. `call(f, …)` del prelude web sigue llamando a `f(…)` si `f` es una función.

### SSTV con el demodulador FM en wasm

`examples/sstv_wasm.spk` = `sstv_w.spk` + el bucle por muestra del demodulador FM compilado desde `examples/sstv_fm.spk` (un bloque `wasmc{}`).
`wasmc{}` admite ahora `float_array` como **parámetro** (entra como puntero+longitud; el glue y `worker("x.wasm")` copian el array a la memoria wasm con `__alloc_f64` y lo liberan con `__free_inputs`).
Regenerar: `spork run sstv_fm.spk` (con `#@rs` en la cabecera) → copiar `sstv_fm.wasm` a `examples/assets/` → `bun build_fm_wasm.ts` (genera `sstv_fm_wasm.js`, wasm en base64, y `sstv_dsp_wasm.js`).
Imagen decodificada idéntica a la de JS; 81 s de audio en ~0,35 s (el JS, ~0,40 s) y un `.wasm` de 17 KB.

#### Arrays nativos en `wasmc{}`
Si una función `wasmc{}` con `float_array` (parámetro o retorno) **tipa todos sus locales** (`s: f64 = 0.0`, `i: i64 = 0`, `out: float_array = []`), se emite en Rust nativo: `float_array` es un `Vec<f64>`, `x[i]`, `x[i] = v`, `x.push(v)`, `len(x)`, `while`, `+=` y `sqrt/abs/floor/…` sin pasar por `SporkValue`. Si queda algún local sin tipo, la función va por el camino dinámico de siempre (más lento, pero admite cualquier cosa). Acceso fuera de rango = trap de wasm (no `undefined`).

### Ejemplo: Titanic con random forest (`examples/titanic.spk` + `titanic_worker.htx`)

Datos: el `train.csv` oficial de Kaggle (`examples/assets/train.csv`, 891 pasajeros), leído con `from_csv`. Modelo: `ml-random-forest` por CDN
(`import * as ml from "cdn=ml-random-forest@2.1.0/+esm"`), entrenado dentro de un worker con `new ml.RandomForestClassifier({…})`.
El entrenamiento se reparte con `pool("titanic_worker.htx", 4)`: cada worker entrena 25 árboles (misma partición 80/20, semilla distinta) y devuelve los votos por pasajero de prueba; la página suma los votos y calcula precisión y matriz. En un equipo de 2 núcleos tarda ~11 s frente a ~14 s con un solo worker (más núcleos, más ganancia).
La página muestra la precisión sobre el 20 % que el modelo no vio, la matriz de aciertos, y permite predecir un caso propio
(fracción de árboles que votan «sobrevive»). Mientras entrena, el cronómetro de la página sigue corriendo.
Notas: `noOOB: true` es necesario (con pocos árboles la librería falla en el cálculo out-of-bag); `fn` es palabra reservada, no se puede usar como nombre de propiedad (`r.fn`);
`a..b` es inclusivo y `a...b` exclusivo; cada árbol usa un subconjunto de columnas (`modelo.indexes[i]`), así que para contar votos hay que dárselas igual.
`state { x = nil }` ahora vale `null` (antes llegaba como `undefined` y `x == nil` nunca era verdadero).

#### `pool("x.htx", n)` — varios workers del mismo archivo
`p = pool("w.htx", n)` crea `n` workers (por defecto `navigator.hardwareConcurrency`, entre 1 y 16). `p.send(m)` reparte por turnos, `p.send_to(i, m)` elige worker, `p.broadcast(m)` envía a todos,
`p.on_message(fn(r, i) { … })` recibe el mensaje y el índice del worker, `p.size`, `p.close()`. Solo para workers de Spork (`.htx`), no para `.wasm`; no se puede llamar desde dentro de un worker.

`new` ahora vale en JS/web: `new Foo(x)` y `new ns.Foo(x)` (clase de una librería importada).
