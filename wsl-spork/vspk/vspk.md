# vspk — referencia técnica

`vspk` es el launcher nativo de Spork. Muestra HTML en una ventana nativa (wry/tao/WebView2), lanza apps de consola en cmd, y empaqueta/ejecuta distribuciones `.wax`. No compila Spork — eso lo hace `sporkc.js` (Bun). vspk solo abre ventanas y orquesta procesos.

---

## Modos de uso

### Archivos

| Comando | Qué hace |
|---|---|
| `vspk archivo.htv` | Abre el HTML/Visual Spork en ventana nativa |
| `vspk archivo.html` | Igual — HTML puro directo |
| `vspk archivo.spk` | Si tiene `import "gui"/"zero"` → ventana nativa. Si no → consola |
| `vspk archivo.htx` | App de consola → `cmd /K bun sporkc run archivo.htx` |
| `vspk archivo.wax` | Extrae el paquete y lanza la app (`.htv` → ventana, `.htx` → consola) |

### Comandos

| Comando | Qué hace |
|---|---|
| `vspk build <archivo>` | Empaqueta `.spk`/`.htv`/`.htx` + assets → `.wax` |
| `vspk build wax <archivo>` | Alias de lo anterior |
| `vspk --config ventana.json` | Abre ventana desde configuración JSON |
| `vspk http://...` | Abre una URL en ventana nativa |
| `vspk https://...` | Igual |

### Flags

| Flag | Efecto |
|---|---|
| `--devtools` | Abre DevTools al arrancar |
| `--v` / `--view` | Fuerza apertura de `.htx` como ventana web en vez de consola |
| `--window-size=WxH` | Tamaño de ventana para modo URL |
| `--title=<texto>` | Título de ventana para modo URL |

---

## Configuración de ventana (frontmatter `.htv`)

El frontmatter son líneas `clave: valor` al inicio del archivo, antes del HTML.

| Campo | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `title` | string | `"vspk"` | Título de la ventana |
| `width` | número | `1024` | Ancho inicial |
| `height` | número | `768` | Alto inicial |
| `min_width` | número | `0` | Ancho mínimo |
| `min_height` | número | `0` | Alto mínimo |
| `x` | número | — | Posición X inicial |
| `y` | número | — | Posición Y inicial |
| `fullscreen` | bool | `false` | Pantalla completa al arrancar |
| `frameless` | bool | `false` | Sin bordes/decoraciones |
| `always_on_top` | bool | `false` | Ventana siempre encima |
| `transparent` | bool | `false` | Fondo transparente |
| `devtools` | bool | `false` | Abrir DevTools al arrancar |
| `on_close` | string | — | Comportamiento al cerrar (`hide`, `minimize`, `confirm`, `exec:<cmd>`) |
| `icon` | path | — | Ruta al icono (`.ico`/`.png`) |

---

## API nativa JS (`window.__vspk`)

Disponible en toda app abierta con vspk. Comunicación via HTTP local (IPC bidireccional real — no postMessage).

### Ventana

```js
__vspk.setTitle(texto)        // Cambia el título
__vspk.close()                // Cierra la ventana
__vspk.confirmClose()         // Confirma el cierre (tras vspk:closeRequested)
__vspk.cancelClose()          // Cancela el cierre
```

### Clipboard

```js
__vspk.clipboard.write(texto) // Escribe en el portapapeles
__vspk.clipboard.read()       // Lee el portapapeles → string
```

### Notificaciones

```js
__vspk.notify(titulo, cuerpo) // Notificación nativa del SO
```

### Sistema de archivos

```js
__vspk.readFile(path, enc?)   // Lee un archivo (enc: 'utf8'|'base64', default 'utf8')
__vspk.writeFile(path, data)  // Escribe un archivo
__vspk.exists(path)           // Comprueba si existe → bool
__vspk.readDir(path)          // Lista un directorio → [{name, isDir}]
__vspk.watch(path, cb)        // Vigila cambios → devuelve watchId
__vspk.watchStop(id)          // Detiene un watcher
```

### Red

```js
__vspk.fetch(url, opts?)      // fetch sin restricciones CORS
// opts: { method, headers, body, timeout, redirect }
```

### Entorno

```js
__vspk.env(key?)              // Lee variable de entorno (o todas si sin key)
```

### Diálogos

```js
__vspk.dialog(opts)           // Diálogo nativo
// opts: { type: 'open'|'save'|'message'|'confirm', ... }
```

### Eventos

```js
__vspk.emit(event, payload)   // Emite evento hacia procesos externos (IPC)
```

### WebSocket (canal bidireccional con procesos externos)

```js
const ws = await __vspk.ws()  // Devuelve WebSocket ya conectado al servidor WS de vspk
__vspk.wsSend(msg)            // Atajo: conecta si no lo está y envía
```

### Teclado

| Tecla | Acción |
|---|---|
| `F11` | Toggle fullscreen |
| `F12` | Abrir DevTools (si habilitado) |

### Evento de cierre

```js
window.addEventListener('vspk:closeRequested', () => {
    // Llamar a __vspk.confirmClose() o __vspk.cancelClose()
})
// Se activa cuando on_close: confirm y el usuario pulsa X
```

---

## Canales IPC externos

Procesos externos (Python, Go, C, etc.) pueden comunicarse con la ventana sin ser parte del HTML.

| Canal | Descripción |
|---|---|
| **Named pipe / Unix socket** | `\\.\pipe\vspk` (Win) / `/tmp/vspk.sock` (Unix) — comandos genéricos |
| **WebSocket** | Puerto aleatorio inyectado en `window.__vspk_ws_port` — igual accesible desde fuera |
| **HTTP IPC** | `POST http://127.0.0.1:<puerto>/invoke` — lo usa `__vspk.invoke()` internamente |

---

## WAX — formato de distribución

Un `.wax` es un ZIP store (sin compresión) con esta estructura:

```
app.htv   ← entry point GUI  (o app.htx para consola)
app.ico   ← icono (opcional)
assets/   ← imágenes, audio, datos
*.wasm    ← módulos WebAssembly
```

**Build** (`vspk build app.spk`):
- `.htv`/`.htx` → se empaqueta tal cual
- `.spk` GUI/zero → se compila a HTML via `spork --print-html` → `app.htv`
- `.spk` consola → se copia tal cual → `app.htx`
- Assets del directorio se incluyen (excluye `.spk`, `.js`, `.ts`, `.map`, `.wax`, `node_modules`, `dist`, `.git`)

**Run** (`vspk archivo.wax`):
- Extrae en `%TEMP%\spork-wax-<nombre>-<hash>\`
- `app.htv` → ventana nativa vspk
- `app.htx` → `cmd /K bun sporkc run app.htx` (nueva ventana de consola)

---

## Backend WS sidecar (bun{} / load_server{} / server_push{})

Cuando el `.spk` usa bloques `bun{}`, `load_server{}` o `server_push{}`, vspk lanza automáticamente un proceso `bun sporkc --run-ws <archivo>` como sidecar. El puerto se negocia via stderr (`WS_PORT=<n>`) y se inyecta en el HTML reemplazando el placeholder `59999`.

---

## Servidor de assets local

Todos los archivos del directorio del `.htv`/`.spk` quedan accesibles via `http://127.0.0.1:<puerto>/`. Esto permite que el HTML cargue imágenes, audio, WASM, etc. con rutas relativas sin restricciones CORS.

Proxy inverso incluido: peticiones a `/proxy?url=<url>` las hace Rust en nombre del WebView (para URLs externas que bloquearía CORS).

---

## Permisos WebView

vspk concede automáticamente:
- **Cámara** — `PermissionResponse::Allow`
- **Micrófono** — `PermissionResponse::Allow`
- El resto → comportamiento por defecto del sistema

---

## Detección automática de tipo de app (.spk)

vspk detecta si un `.spk` es GUI o consola leyendo el source:

| Patrón | Tipo |
|---|---|
| `import "gui"` / `import "vspk"` | GUI |
| `import "q5"` / `import "three"` / `import "p5"` / `import "sketch"` / `import "turtle"` / `import "plot"` | GUI |
| `import { } from "gui"` / `from "vspk"` | GUI |
| `app "..."` | GUI (Visual Spork) |
| `import "zero"` | GUI (SporkZero) |
| `# @mode "webgl"` | GUI (SporkZero WebGL) |
| `WIDTH=` / `HEIGHT=` | GUI (SporkZero canvas) |
| `def draw()` + `def update(` | GUI (SporkZero canvas) |
| Nada de lo anterior | Consola → `.htx` |

---

## Lo que falta por implementar

### Funcionalidad pendiente

| Característica | Estado | Notas |
|---|---|---|
| **`vspk run wax <archivo>`** | ❌ No existe | Alias explícito — actualmente solo `vspk archivo.wax` |
| **Actualización en caliente (live reload)** | ❌ No implementado | El watch de archivos existe (`__vspk.watch`) pero vspk no recarga la ventana automáticamente al cambiar el `.htv`/`.spk` |
| **Múltiples ventanas** | ❌ No implementado | Una instancia vspk = una ventana. Para múltiples hay que lanzar varios procesos |
| **`vspk build` para `.htx` con assets** | ⚠️ Parcial | Copia el `.spk` como `app.htx` pero si el `.htx` necesita assets en producción, el `is_gui_spk()` debe ser preciso |
| **Modo `--print-html` timeout** | ❌ Sin timeout | Si `bun sporkc --print-html` se cuelga, `build_wax` espera indefinidamente |
| **Compresión en `.wax`** | ❌ Sin compresión | ZIP store (method=0). Deflate reduciría el tamaño en apps con mucho JS/HTML |
| **Firma/verificación de `.wax`** | ❌ No existe | No hay integridad criptográfica del paquete |
| **Icono en la barra de tareas para `.htx` en consola** | ❌ No aplica | El cmd.exe no recibe icono personalizado |
| **`--config` JSON completo** | ⚠️ Parcial | Solo lee `file`, `title`, `width`, `height`. Ignora `frameless`, `always_on_top`, `transparent`, `on_close`, `icon`, etc. |
| **Argumentos pasados a la app** | ❌ No implementado | No hay forma de pasar args del usuario a la app dentro del `.wax` o `.htv` |
| **Modo kiosco** | ❌ No implementado | Fullscreen sin posibilidad de salir (útil para instalaciones) |
| **Auto-update de `.wax`** | ❌ No implementado | Sin mecanismo de comprobación de versión o actualización |
| **Protocolo personalizado** (`spork://`) | ❌ No implementado | Registro en el SO para abrir `.wax` con doble clic via URI scheme |
| **macOS `.app` bundle** | ❌ No implementado | `build wax` genera un ZIP plano, no un bundle macOS correcto |
| **Linux `.AppImage` / `.deb`** | ❌ No implementado | Sin empaquetado nativo para Linux |
| **Splash screen** | ❌ No implementado | La ventana aparece en blanco mientras carga el HTML |
| **`vspk build` → icono embed en `.exe`** | ❌ No implementado | El `.wax` guarda el icono pero no hay forma de crear un launcher `.exe` con icono propio para distribuir |
| **IPC named pipe en Linux** | ⚠️ Probablemente roto | El código usa `/tmp/vspk.sock` pero hay que verificar que `vspk_ipc` lo implemente en Unix |
| **Permisos de geolocalización** | ❌ Denegado por defecto | `PermissionResponse::Default` — el SO puede denegar |
| **`__vspk.moveWindow(x, y)`** | ❌ No expuesto en JS | La API de ventana no incluye mover/redimensionar desde JS |
| **`__vspk.resizeWindow(w, h)`** | ❌ No expuesto en JS | Igual |
| **`__vspk.minimize()` / `maximize()`** | ❌ No expuesto en JS | Sin control de estado de ventana desde JS |
| **`__vspk.getWindowSize()`** | ❌ No expuesto en JS | Sin query de tamaño actual desde JS |

### Bugs conocidos

| Bug | Descripción |
|---|---|
| **`.spk` consola desde doble clic en Explorer** | Usa `start "" cmd /K` que puede fallar desde proceso sin consola. El path del `.wax` lo hace bien (`.arg("/K")`), el path de `.spk` directo aún usa `raw_arg` con `start ""` |
| **`is_gui_spk` puede dar falso positivo** | `WIDTH=` o `HEIGHT=` solos en cualquier contexto detectan como SporkZero — podría ser un archivo de configuración con esas variables |
| **Hash del directorio temporal** | El hash de `run_wax` usa los últimos 32 chars alfanuméricos de la ruta — dos `.wax` en rutas similares podrían colisionar (resuelto con borrado previo, pero el nombre puede colisionar) |
| **`--config` JSON ignora la mayoría de campos** | Ver tabla de pendientes arriba |
