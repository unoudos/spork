# plantilla_proc — página (spork.css) + proceso hijo en 3 ficheros

Copia la carpeta y cambia:
- `plantilla.htv`: la interfaz (HTML + `spork.min.css`) y qué hacer con cada respuesta (`onMessage`).
- `assets/servidor.py`: edita `responde(msg)`. Una línea entra, una línea sale.
- `assets/spork_proc.js`: el helper (cola, arranque, errores). No hace falta tocarlo.

```js
const py = SporkProc('assets/servidor', { onMessage: m => ..., onError: t => ... });
py.send({ texto: 'hola' });          // objeto → JSON; texto → tal cual
```
`modo: 'una'` (por defecto) = una respuesta por petición, y mientras espera solo guarda la última (sliders fluidos).
`modo: 'flujo'` = el script puede contestar varias líneas por petición.

`SporkProc('assets/x')` busca `x.exe`, `x` o `x.py`: sustituir Python por Rust no cambia la página.
Ejecuta con **Ejecutar** en Studio sobre `plantilla.htv`, o `spork run plantilla.htv`.
