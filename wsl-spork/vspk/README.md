# vspk — GUI para Spork (y Python, Bun, PHP, Go, V, C)

`vspk` abre una ventana nativa con un WebView (tao + wry) y dibuja la interfaz con HTML/CSS (`spork.css`).
Tu programa no lleva GUI propia: arranca un pequeño puente HTTP + SSE en `127.0.0.1` y lanza `vspk.exe`.
La misma API funciona igual en todos los lenguajes.

```
tu programa ──(HTTP /cb /event, SSE /events)── vspk.exe (WebView) ── tu ventana
```

## Instalación

1. Compila el ejecutable (`spkgui`): `cargo build --release` → `target/release/vspk.exe` (`vspk` en Linux/macOS).
2. Pon `vspk.exe` junto a tu programa, o define `VSPK_EXE=/ruta/vspk.exe`.
3. Copia la librería de tu lenguaje junto a tu programa:

| Lenguaje | Fichero |
|---|---|
| Spork (py / js / rs / kt) | `vspk.spk` → `import "vspk.spk"` |
| Python | `vspk.py` |
| Bun / JS | `vspk.js` |
| PHP | `vspk.php` |
| Go | `vspk.go` |
| V | `v/vspk/vspk.v` (módulo `vspk`) |
| C | `c/vspk.h` (cabecera única) |

Un `icon.ico` o `icon.png` junto al programa se usa como icono de **todas** las ventanas.

## Ejemplo mínimo (Spork)

```spork
import "vspk.spk"

let gui = App("Hola", 480, 320)
let n = gui.state("n", 0)
gui.add(Card(
  H2("Contador"),
  Row(Button("-", gui.on_click(fn() { n.dec() }), "outlined"), H3(n), Button("+", gui.on_click(fn() { n.inc() })))
))
gui.run()
```

`demo.spk` recorre todo lo que hay (secciones 1–14).

## Estado y eventos

- `gui.state(nombre, valor)` → `get()`, `set(v)`, `inc()`, `dec()`. Se refleja en la página al instante.
- Widgets enlazados (`Input`, `Checkbox`, `Select`, `Slider`) escriben en su estado; Spork lo lee con `get()`.
- `Button(texto, gui.on_click(fn))` ejecuta `fn` en tu programa. `Button(texto, js)` es JS puro en la página (instantáneo).
- `gui.eval_js("código")` ejecuta JS en la ventana principal.
- `gui.on_key(fn(e))` (`e["key"]`, `ctrl`, `shift`, `alt`, `meta`) · `gui.on_close(fn)` (devuelve `false` para cancelar).
- `gui.run_every(ms, fn)` · `gui.run_after(ms, fn)`.
- Ventana: `set_title`, `notify(titulo, texto)`, `copy_text`, `quit`, `toast`.

## Ventanas extra

```spork
let ajustes = gui.window("Ajustes", 360, 240)
ajustes.add(Col(H4("Ajustes"), Input("Nombre", nombre)))
ajustes.show()   ajustes.close()   ajustes.set_title("…")   ajustes.eval_js("…")
```

Cada ventana extra es otro proceso `vspk`; los estados se comparten entre todas.

## Menús

`MenuBar(Menu("Archivo", MenuItem("Abrir", gui.on_click(fn), "ctrl+o"), MenuSep(), …))`

Si `vspk.exe` lo permite, se crea un **menú nativo del sistema** (muda) y la barra HTML se oculta; si no, se queda la barra HTML.
Los atajos de teclado funcionan en los dos casos. `VSPK_NO_NATIVE_MENU=1` fuerza la barra HTML.

## Diálogos

| Qué | Spork | Resultado |
|---|---|---|
| Archivo / carpeta | `pick_file(titulo, fn)`, `save_file`, `pick_folder` | ruta, o `nil` si se cancela |
| Mensaje | `message(texto, fn)` | `fn()` al cerrar (pasa `nil` si no necesitas nada) |
| Confirmar | `confirm(texto, fn(ok))` | `true` / `false` |
| Pedir texto | `prompt(texto, fn(t), "valor inicial")` | texto, o `nil` si se cancela |

## Tabla, lista y árbol

```spork
Table(columnas, filas, on_select, on_dblclick, on_sort, sortable, multi, header, height, id)
```

```spork
Table(["Nombre", "Edad"], [["Ana", 31], ["Luis", 28]],
  fn(d) { print(d["row"]) },      # selección
  nil, nil, true, false, true, "", "tabla")
```

- Clic en la cabecera ordena (▲/▼; numérico si son números). `multi` permite Ctrl/Shift.
- `on_select(d)`: `d["index"]` (posición original en `filas`), `d["row"]`, `d["indexes"]`, `d["rows"]`.
- `on_sort(d)`: `d["col"]`, `d["dir"]` (1 asc, -1 desc, 0 sin orden).
- Columnas: `"texto"` o `{"label": "Edad", "align": "right", "width": 80}`. `height: "240px"` activa el scroll.
- Cambiar datos (hace falta `id`): `gui.table_set("tabla", filas)`, `table_set_cols`, `table_select(id, i)`, `table_sort(id, col, dir)`.
- `Listbox(items, on_select, on_dblclick, height, id)`: una columna sin cabecera; el elemento es `d["row"][0]`.
- `Tree(nodos, on_select, on_dblclick, height, id)` con nodos `{"label", "id", "open", "children"}`; `d["path"]`, `d["label"]`, `d["id"]`. Cambiar: `gui.tree_set(id, nodos)`.
- Para una ventana extra: `ventana.eval_js(table_set_js(id, filas))`.

**Selectores:** `ColorPicker(estado)` y `DatePicker(estado)` / `DatePicker(estado, true)` (fecha y hora).

## Otros lenguajes: diferencias de nombres

| | Tabla | Modales |
|---|---|---|
| Python | `Table(cols, rows, on_select=…)`, `Listbox`, `Tree`, `app.table_set(id, rows)` | `app.message/confirm/prompt` |
| Bun/JS | `Table(cols, rows, { onSelect })`, `app.tableSet(id, rows)` | `app.message/confirm/prompt` |
| PHP | `$app->Table($cols, $rows, ['onSelect' => fn($d) => …])` (el `Table()` suelto es la tabla estática antigua) | `$app->message/confirm/prompt` |
| Go | `app.Table(cols, rows, TableOpts{ID, OnSelect…})`, `TreeNode` | `app.Message/Confirm/Prompt` |
| V | `app.table(cols, rows, id: 'tabla', on_select: …)`, `TableEvent`, `TreeNode` | `app.message/confirm/prompt` |
| C | `vspk_table(app, id, cols, cells, opts, …)`, `vspk_json_item(json,"row",0)` | `vspk_message/confirm/prompt` |

## Canvas

`gui.canvas("id", w, h)` → `color`, `line_width`, `font`, `line`, `rect`, `circle`, `text`, `erase`, `on_mouse`.

## Seguridad

Los ids de callback y los eventos internos llevan un token aleatorio por ejecución (`cb_<token>_<n>`, `__<evento>_<token>`):
otra web local no puede dispararlos. El puente solo escucha en `127.0.0.1`.

## Problemas típicos

| Síntoma | Causa / solución |
|---|---|
| "No encuentro vspk" | Pon `vspk.exe` junto al programa o define `VSPK_EXE`. |
| Botones o contadores no se actualizan | Usa un `vspk.exe` reciente (sirve `/spork.css` y `/spork.js`); en consola no deben salir 404. |
| Tabla / árbol vacíos | Falta recompilar `vspk.exe` con el `dialogs.js` nuevo (lleva el código de tablas). |
| La ventana extra no tiene icono | Pon `icon.ico` / `icon.png` junto al programa. |
| La notificación sale como "Windows PowerShell" | Usa el `vspk_api.rs` nuevo (cambia el nombre en la constante `NOMBRE`). |
| Kotlin: error de `set` / args | Llama a `message`, `prompt`, `table_set`, `table_sort` con **todos** los argumentos. |

## Qué cambió en `vspk.exe`

- Sirve `/spork.css` y `/spork.js` incrustados.
- `dialogs.js` (incrustado) añade los widgets de tabla, lista y árbol.
- Menú nativo con `muda` (Windows / macOS / Linux) con respaldo en la barra HTML.
- `set_title` cambia también el título real de la ventana.
- Notificaciones con nombre propio.

## Estado de pruebas

Probado en Windows con Python, Bun y Rust (demo completo). PHP, Go, V, C y Kotlin pasan las pruebas automáticas
con un `vspk.exe` simulado. macOS y Linux sin probar en real.
