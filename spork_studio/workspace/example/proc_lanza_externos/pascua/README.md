# proc_pascua — consola web con cálculo en Rust nativo

- `pascua.spk` (`#@rs`): programa de consola; lee un año por línea y responde `25 de Abril`.
- `pascua.htx`: página (consola web) que lo lanza con `proc("assets/pascua")`, manda el año y pinta la respuesta.

## Probar
1. Compila el programa: `spork run pascua.spk` (la primera vez también lo ejecuta; escribe un año y Enter).
   El binario queda en `rust_out/target/release/pascua(.exe)`.
2. Copia ese `pascua.exe` junto a `pascua.htx`.
3. `spork run pascua.htx` (o ábrelo con spkui). Escribe años en la consola web.

`proc("assets/pascua")` busca `pascua.exe` (Windows), `pascua` (Linux/macOS) o `pascua.py` en `assets/` (dentro de la carpeta de la página).
En Android cargaría `pascua.dex` (módulo Kotlin) con el mismo protocolo.

## Android
El mismo `pascua.spk` se compila a un módulo `.dex` (necesita `kotlinc` y Android SDK Build-Tools, que trae Android Studio):

    spork run pascua.spk --target=dex      # genera pascua.dex junto al .spk (sin tocar la cabecera #@rs)

Copia `pascua.dex` en `assets/` en la app de spkui-android: `proc("assets/pascua")` lo carga en la propia app.
(Un `.spk` solo dedicado a Android puede llevar `#@dex` como cabecera.)
